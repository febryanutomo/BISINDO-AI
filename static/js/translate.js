import { startCamera, stopCamera, cameraErrorMessage } from "./camera.js";
import { createHandTracker, drawHands } from "./hand_tracker.js";
import { loadClassifier } from "./classifier.js";

const $ = (id) => document.getElementById(id);
const video = $("video");
const canvas = $("overlay");

const MIN_CONFIDENCE = 0.85;
const SMOOTH_FRAMES = 8;
const HOLD_MS = 1000;
const SPACE_MS = 1500;
const SPACE_LABEL = "SPASI";
const NONE_LABEL = "BUKAN";
const hasHistory = Boolean($("history-text"));
const messageEl = $("camera-message") ?? $("message");

let stream = null;
let tracker = null;
let trackerPromise = null;
let classifier = null;
let classifierPromise = null;
let frameRequest = 0;
let session = 0;

let recent = [];
let held = { label: null, since: 0, added: false };
let historyText = "";
let handsGoneSince = 0;
let lastEmitted = "";

function setStatus(id, state, text) {
  const item = $(id);
  item.dataset.state = state;
  const label = item.querySelector("strong");
  if (label.textContent !== text) label.textContent = text;
}

function setMessage(text, isError = false) {
  messageEl.textContent = text;
  messageEl.classList.toggle("error", isError);
}

function setButtons({ start, stop, restart }) {
  $("btn-start").disabled = !start;
  $("btn-stop").disabled = !stop;
  $("btn-restart").disabled = !restart;
}

function loadTracker() {
  trackerPromise ??= createHandTracker().catch((error) => {
    trackerPromise = null;
    throw error;
  });
  return trackerPromise;
}

function loadModel() {
  classifierPromise ??= loadClassifier().catch((error) => {
    classifierPromise = null;
    throw error;
  });
  return classifierPromise;
}

async function prepareModel() {
  if (classifier) return;
  setStatus("status-model", "warn", "Memuat");
  try {
    classifier = await loadModel();
    setStatus("status-model", "ok", `Siap (${classifier.classes.length} kelas, ${classifier.nFeatures} fitur)`);
    $("model-notice").hidden = true;
  } catch (error) {
    console.warn("Model gagal dimuat:", error);
    setStatus("status-model", "error", "Gagal dimuat");
    $("model-notice").hidden = false;
    $("model-notice").textContent = error.message;
  }
}

async function start() {
  const current = ++session;
  setButtons({ start: false, stop: true, restart: false });
  setStatus("status-camera", "warn", "Menunggu izin");
  setMessage("Meminta izin kamera...");
  const modelReady = prepareModel();

  let newStream;
  try {
    newStream = await startCamera(video);
  } catch (error) {
    if (current !== session) return;
    stop(cameraErrorMessage(error), true);
    return;
  }
  if (current !== session) {
    newStream.getTracks().forEach((track) => track.stop());
    return;
  }

  stream = newStream;
  stream.getVideoTracks()[0].addEventListener("ended", () => {
    if (current === session) stop("Kamera terputus.", true);
  });
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  video.parentElement.style.aspectRatio = `${video.videoWidth} / ${video.videoHeight}`;
  $("video-placeholder").hidden = true;
  setStatus("status-camera", "ok", "Aktif");
  setButtons({ start: false, stop: true, restart: true });
  setStatus("status-hand", "warn", "Memuat detektor");
  setMessage("Memuat detektor tangan. Pertama kali bisa agak lama.");

  try {
    tracker = await loadTracker();
  } catch (error) {
    console.warn("Detektor tangan gagal dimuat:", error);
    if (current !== session) return;
    setStatus("status-hand", "error", "Detektor gagal");
    setMessage('Detektor tangan gagal dimuat. Periksa internet, lalu tekan "Ulangi Kamera".', true);
    return;
  }
  await modelReady;
  if (current !== session) return;
  setMessage(
    classifier
      ? hasSpacePose()
        ? "Siap. Tahan huruf sekitar 1 detik supaya masuk. Kepalkan tangan untuk spasi. Turunkan tangan sebentar untuk mengulang huruf."
        : "Siap. Tahan huruf sekitar 1 detik supaya masuk. Turunkan tangan sebentar untuk mengulang huruf, atau sekitar 1,5 detik untuk spasi."
      : "Kamera dan detektor tangan siap, tetapi model AI belum bisa dipakai."
  );
  runLoop(current);
}

function runLoop(current) {
  let lastVideoTime = -1;
  let frames = 0;
  let since = performance.now();

  function tick() {
    if (current !== session) return;
    const now = performance.now();

    if (video.currentTime !== lastVideoTime) {
      lastVideoTime = video.currentTime;
      try {
        const result = tracker.detectForVideo(video, now);
        showHands(result.landmarks);
        classify(result.landmarks, now);
        frames++;
      } catch (error) {
        console.warn("Deteksi tangan berhenti:", error);
        setStatus("status-hand", "error", "Deteksi gagal");
        setMessage('Deteksi tangan bermasalah. Tekan "Ulangi Kamera".', true);
        return;
      }
    }

    if (now - since >= 1000) {
      $("fps").textContent = Math.round((frames * 1000) / (now - since));
      frames = 0;
      since = now;
    }
    frameRequest = requestAnimationFrame(tick);
  }
  tick();
}

function showHands(hands) {
  drawHands(canvas, hands);
  $("hand-count").textContent = hands.length;
  if (hands.length > 0) setStatus("status-hand", "ok", "Terdeteksi");
  else setStatus("status-hand", "off", "Tidak terlihat");
}

function classify(hands, now) {
  if (!classifier) return;
  if (hands.length === 0) {
    recent = [];
    held = { label: null, since: 0, added: false };
    showPrediction(null, 0);
    setStatus("status-process", "off", "Menunggu tangan");
    handsGoneSince ||= now;

    if (!hasSpacePose() && lastEmitted && lastEmitted !== " " && now - handsGoneSince >= SPACE_MS) emit(" ");
    return;
  }
  handsGoneSince = 0;

  setStatus("status-process", "ok", "Berjalan");
  recent.push(classifier.predict(hands, video.videoWidth, video.videoHeight));
  if (recent.length > SMOOTH_FRAMES) recent.shift();

  const votes = {};
  for (const p of recent) {
    votes[p.label] ??= { count: 0, conf: 0 };
    votes[p.label].count++;
    votes[p.label].conf += p.confidence;
  }
  const [label, vote] = Object.entries(votes).sort((a, b) => b[1].count - a[1].count)[0];
  const confidence = vote.conf / vote.count;

  if (label === NONE_LABEL || confidence < MIN_CONFIDENCE || vote.count < recent.length / 2) {
    showPrediction(null, confidence);
    held = { label: null, since: 0, added: false };
    return;
  }
  showPrediction(label, confidence);

  if (held.label !== label) held = { label, since: now, added: false };
  else if (!held.added && now - held.since >= HOLD_MS) {
    held.added = true;
    if (label === SPACE_LABEL) {
      if (lastEmitted && lastEmitted !== " ") emit(" ");
    } else {
      emit(label);
    }
  }
}

function hasSpacePose() {
  return Boolean(classifier?.classes.includes(SPACE_LABEL));
}

function emit(text) {
  lastEmitted = text;
  const type = text === " " ? "bisindo:space" : "bisindo:letter";
  window.dispatchEvent(new CustomEvent(type, { detail: { letter: text } }));
  if (hasHistory) addToHistory(text);
}

function showPrediction(label, confidence) {
  $("pred-letter").textContent = label === SPACE_LABEL ? "spasi" : label ?? "-";
  $("pred-confidence").textContent = label ? `${Math.round(confidence * 100)}%` : "-";
}

function addToHistory(text) {
  historyText += text;
  renderHistory();
}

function renderHistory() {
  $("history-text").textContent = historyText || "Belum ada huruf yang dikenali.";
}

function stop(message = "Kamera dihentikan.", isError = false) {
  session++;
  cancelAnimationFrame(frameRequest);
  stopCamera(video, stream);
  stream = null;
  canvas.getContext("2d").clearRect(0, 0, canvas.width, canvas.height);
  $("video-placeholder").hidden = false;
  $("hand-count").textContent = "0";
  $("fps").textContent = "-";
  recent = [];
  held = { label: null, since: 0, added: false };
  handsGoneSince = 0;
  lastEmitted = "";
  showPrediction(null, 0);
  setStatus("status-camera", isError ? "error" : "off", isError ? "Bermasalah" : "Tidak aktif");
  setStatus("status-hand", "off", "Belum diperiksa");
  setStatus("status-process", "off", "Tidak berjalan");
  setButtons({ start: true, stop: false, restart: false });
  setMessage(message, isError);
}

$("btn-start").addEventListener("click", start);
$("btn-stop").addEventListener("click", () => stop());
$("btn-restart").addEventListener("click", () => {
  stop();
  start();
});
if (hasHistory) {
  $("btn-space").addEventListener("click", () => addToHistory(" "));
  $("btn-backspace").addEventListener("click", () => {
    historyText = historyText.slice(0, -1);
    renderHistory();
  });
  $("btn-clear").addEventListener("click", () => {
    historyText = "";
    lastEmitted = "";
    renderHistory();
  });
}
window.addEventListener("pagehide", () => stop());
