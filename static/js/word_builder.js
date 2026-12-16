const STORAGE_KEY = "bisindo-word-history";
const MAX_LENGTH = 60;
const MAX_HISTORY = 20;

const $ = (id) => document.getElementById(id);
let word = "";
let history = loadHistory();

function loadHistory() {
  try {
    const data = JSON.parse(localStorage.getItem(STORAGE_KEY));
    return Array.isArray(data) ? data.filter((item) => typeof item?.text === "string") : [];
  } catch {
    return [];
  }
}

function storeHistory() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(history));
    return true;
  } catch {
    return false;
  }
}

function setMessage(text) {
  $("message").textContent = text;
}

function renderWord() {
  $("word").textContent = word || "Belum ada huruf";
  $("word").classList.toggle("empty", !word);
  $("btn-space").disabled = !word || word.endsWith(" ") || word.length >= MAX_LENGTH;
  $("btn-delete").disabled = !word;
  $("btn-clear").disabled = !word;
  $("btn-save").disabled = !word.trim();
}

function renderHistory() {
  const items = history.map((entry, index) => {
    const item = document.createElement("li");
    const info = document.createElement("div");
    const text = document.createElement("strong");
    const time = document.createElement("small");
    const remove = document.createElement("button");

    text.textContent = entry.text;
    time.textContent = new Date(entry.savedAt).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" });
    remove.type = "button";
    remove.className = "link-button";
    remove.textContent = "Hapus";
    remove.setAttribute("aria-label", `Hapus ${entry.text} dari riwayat`);
    remove.addEventListener("click", () => {
      history.splice(index, 1);
      storeHistory();
      renderHistory();
    });

    info.append(text, time);
    item.append(info, remove);
    return item;
  });

  $("history").replaceChildren(...items);
  $("history-empty").hidden = history.length > 0;
  $("btn-clear-history").hidden = history.length === 0;
}

export function addLetter(letter) {
  const value = String(letter).trim().toUpperCase();
  if (!/^[A-Z]$/.test(value)) {
    setMessage("Isi satu huruf A sampai Z.");
    return false;
  }
  if (word.length >= MAX_LENGTH) {
    setMessage(`Maksimal ${MAX_LENGTH} karakter.`);
    return false;
  }
  word += value;
  setMessage("");
  renderWord();
  return true;
}

$("add-form").addEventListener("submit", (event) => {
  event.preventDefault();
  if (addLetter($("letter").value)) $("letter").value = "";
  $("letter").focus();
});

function addSpace() {
  if (!word || word.endsWith(" ") || word.length >= MAX_LENGTH) return;
  word += " ";
  setMessage("");
  renderWord();
}

$("btn-space").addEventListener("click", addSpace);

window.addEventListener("bisindo:letter", (event) => addLetter(event.detail.letter));
window.addEventListener("bisindo:space", addSpace);

$("btn-delete").addEventListener("click", () => {
  word = word.slice(0, -1);
  setMessage("");
  renderWord();
});

$("btn-clear").addEventListener("click", () => {
  word = "";
  setMessage("");
  renderWord();
});

$("btn-save").addEventListener("click", () => {
  const text = word.trim();
  history = [{ text, savedAt: Date.now() }, ...history].slice(0, MAX_HISTORY);
  const saved = storeHistory();
  word = "";
  renderWord();
  renderHistory();
  setMessage(saved ? `"${text}" disimpan.` : "Browser menolak penyimpanan. Riwayat hilang jika halaman ditutup.");
});

$("btn-clear-history").addEventListener("click", () => {
  if (!confirm("Hapus semua riwayat kata?")) return;
  history = [];
  storeHistory();
  renderHistory();
});

renderWord();
renderHistory();
