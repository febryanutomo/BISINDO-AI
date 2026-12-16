import { startCamera, stopCamera, cameraErrorMessage } from "./camera.js";
import { createHandTracker, drawHands } from "./hand_tracker.js";

const $ = (id) => document.getElementById(id);
const video = $("video");
const canvas = $("overlay");

const RECORD_MS = 2000;
const COUNTDOWN = 3;
const MIN_HAND_RATIO = 0.7;
const AUTO_PAUSE_MS = 1200;

let stream = null;
let tracker = null;
let frameRequest = 0;
let session = 0;
let latestHands = [];
let recording = null;
let busy = false;
let auto = false;

function setStatus(id, state, text) {
  const item = $(id);
  item.dataset.state = state;
  item.querySelector("strong").textContent = text;
}

function setMessage(text, isError = false) {
  $("message").textContent = text;
  $("message").classList.toggle("error", isError);
}

function setCameraMessage(text, isError = false) {
  $("camera-message").textContent = text;
  $("camera-message").classList.toggle("error", isError);
}

function currentLabel() {
  const custom = $("custom-label").value.trim().toUpperCase().replace(/[^A-Z0-9_]/g, "");
  return custom || document.querySelector('input[name="label"]:checked').value;
}
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function showStats(stats) {
  const custom = [];
  for (const [label, n] of Object.entries(stats)) {
    const el = $(`count-${label}`);
    if (el) {
      el.textContent = n;
      el.classList.toggle("done", n >= 30);
    } else if (n > 0) {
      custom.push(`${label}: ${n}`);
    }
  }
  $("custom-stats").textContent = custom.length ? `Label sendiri: ${custom.join(", ")}` : "";
}

async function loadStats() {
  try {
    const res = await fetch("/api/rekam");
    showStats((await res.json()).stats);
  } catch {
    setMessage("Server tidak bisa dihubungi. Pastikan app.py masih jalan.", true);
  }
}

async function start() {
  const current = ++session;
  $("btn-start").disabled = true;
  $("btn-stop").disabled = false;
  setStatus("status-camera", "warn", "Menunggu izin");
  try {
    stream = await startCamera(video);
  } catch (error) {
    stop(cameraErrorMessage(error), true);
    return;
  }
  if (current !== session) return;
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  video.parentElement.style.aspectRatio = `${video.videoWidth} / ${video.videoHeight}`;
  $("video-placeholder").hidden = true;
  setStatus("status-camera", "ok", "Aktif");
  setCameraMessage("Memuat detektor tangan...");
  try {
    tracker ??= await createHandTracker();
  } catch (error) {
    console.warn(error);
    setStatus("status-hand", "error", "Detektor gagal");
    setCameraMessage("Detektor tangan gagal dimuat. Periksa internet.", true);
    return;
  }
  if (current !== session) return;
  setCameraMessage("Siap merekam.");
  $("btn-record").disabled = false;
  $("btn-auto").disabled = false;
  loop(current);
}

function loop(current) {
  let lastTime = -1;
  function tick() {
    if (current !== session) return;
    if (video.currentTime !== lastTime) {
      lastTime = video.currentTime;
      const now = performance.now();
      const result = tracker.detectForVideo(video, now);
      latestHands = result.landmarks;
      drawHands(canvas, latestHands);
      setStatus("status-hand", latestHands.length ? "ok" : "off", latestHands.length ? "Terdeteksi" : "Tidak terlihat");
      if (recording) {
        recording.frames.push({
          t: Math.round(now - recording.start),
          hands: latestHands.slice(0, 2).map((hand) => hand.map((p) => [round(p.x), round(p.y), round(p.z)])),
        });
      }
    }
    frameRequest = requestAnimationFrame(tick);
  }
  tick();
}

const round = (v) => Math.round(v * 1e5) / 1e5;

async function recordOnce() {
  if (busy) return false;
  busy = true;
  const label = currentLabel();
  $("btn-record").disabled = true;
  try {
    const box = $("countdown");
    box.hidden = false;
    for (let i = COUNTDOWN; i > 0; i--) {
      box.textContent = i;
      setStatus("status-rec", "warn", `Siap-siap (${i})`);
      await sleep(1000);
    }
    box.textContent = "REKAM";
    box.classList.add("live");
    setStatus("status-rec", "error", `Merekam ${label}`);
    recording = { label, start: performance.now(), frames: [] };
    await sleep(RECORD_MS);
    const rec = recording;
    recording = null;
    box.classList.remove("live");
    box.hidden = true;
    setStatus("status-rec", "off", "Siap");

    const withHands = rec.frames.filter((f) => f.hands.length > 0).length;
    if (rec.frames.length === 0 || withHands / rec.frames.length < MIN_HAND_RATIO) {
      setMessage(`Tidak disimpan: tangan hanya terlihat di ${withHands}/${rec.frames.length} frame. Ulangi.`, true);
      return false;
    }
    setStatus("status-save", "warn", "Menyimpan");
    const res = await fetch("/api/rekam", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        label,
        person: $("person").value.trim(),
        width: video.videoWidth,
        height: video.videoHeight,
        duration_ms: RECORD_MS,
        frames: rec.frames,
      }),
    });
    if (!res.ok) throw new Error(`Server menolak (${res.status})`);
    const data = await res.json();
    showStats(data.stats);
    setStatus("status-save", "ok", "Tersimpan");
    setMessage(`Contoh ${label} tersimpan (${rec.frames.length} frame). Total ${label}: ${data.stats[label]}.`);
    return true;
  } catch (error) {
    console.warn(error);
    setStatus("status-save", "error", "Gagal");
    setMessage("Gagal menyimpan. Pastikan app.py masih jalan.", true);
    return false;
  } finally {
    busy = false;
    $("btn-record").disabled = !stream;
  }
}

async function toggleAuto() {
  auto = !auto;
  $("btn-auto").textContent = auto ? "Stop rekam terus" : "Rekam terus";
  $("btn-auto").classList.toggle("btn-primary", auto);
  while (auto && stream) {
    await recordOnce();
    if (auto) await sleep(AUTO_PAUSE_MS);
  }
}

async function undoLast() {
  const label = currentLabel();
  try {
    const res = await fetch(`/api/rekam/terakhir/${label}`, { method: "DELETE" });
    if (res.status === 404) {
      setMessage(`Belum ada rekaman ${label}.`);
      return;
    }
    const data = await res.json();
    showStats(data.stats);
    setMessage(`Rekaman ${label} terakhir dihapus. Total ${label}: ${data.stats[label]}.`);
  } catch {
    setMessage("Gagal menghapus.", true);
  }
}

function stop(message = "Kamera dihentikan.", isError = false) {
  session++;
  auto = false;
  recording = null;
  $("btn-auto").textContent = "Rekam terus";
  $("btn-auto").classList.remove("btn-primary");
  cancelAnimationFrame(frameRequest);
  stopCamera(video, stream);
  stream = null;
  canvas.getContext("2d").clearRect(0, 0, canvas.width, canvas.height);
  $("video-placeholder").hidden = false;
  $("countdown").hidden = true;
  $("btn-start").disabled = false;
  $("btn-stop").disabled = true;
  $("btn-record").disabled = true;
  $("btn-auto").disabled = true;
  setStatus("status-camera", isError ? "error" : "off", isError ? "Bermasalah" : "Tidak aktif");
  setStatus("status-hand", "off", "Belum diperiksa");
  setCameraMessage(message, isError);
}

try {
  $("person").value = localStorage.getItem("bisindo-person") || "";
} catch {}
$("person").addEventListener("change", () => {
  try {
    localStorage.setItem("bisindo-person", $("person").value.trim());
  } catch {}
});

$("btn-start").addEventListener("click", start);
$("btn-stop").addEventListener("click", () => stop());
$("btn-record").addEventListener("click", recordOnce);
$("btn-auto").addEventListener("click", toggleAuto);
$("btn-undo").addEventListener("click", undoLast);
window.addEventListener("pagehide", () => stop());
loadStats();
