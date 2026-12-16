import json
import mimetypes
import re
import string
import time
from pathlib import Path

from flask import Flask, abort, jsonify, render_template, request, url_for

mimetypes.add_type("text/javascript", ".js")

app = Flask(__name__)
STATIC = Path(app.static_folder)
GERAK_DIR = Path(app.root_path) / "data" / "gerak"
GERAK_LABELS = tuple(string.ascii_uppercase) + ("LAIN",)
LABEL_RE = re.compile(r"^[A-Z0-9_]{1,12}$")


def load_letters():
    data = json.loads((STATIC / "data" / "letters.json").read_text(encoding="utf-8"))
    prioritas = {".png": 0, ".webp": 1, ".jpeg": 2, ".jpg": 3}
    berkas = sorted(
        (p for p in (STATIC / "images" / "letters").iterdir() if p.suffix.lower() in prioritas),
        key=lambda p: prioritas[p.suffix.lower()],
    )
    images = {p.stem.upper(): f"images/letters/{p.name}" for p in berkas}
    return [
        {
            "letter": letter,
            "description": data["letters"].get(letter, {}).get("description", ""),
            "moving": letter in data["moving"],
            "image": url_for("static", filename=images[letter]) if letter in images else "",
            "source": data["imageSource"],
        }
        for letter in string.ascii_uppercase
    ]


@app.route("/")
def index():
    return render_template("index.html")


@app.route("/terjemah")
def translate():
    return render_template("translate.html")


@app.route("/susun-kata")
def word_builder():
    return render_template("word_builder.html")


@app.route("/rekam")
def record():
    return render_template("record.html", labels=GERAK_LABELS)


def gerak_stats():
    stats = {label: 0 for label in GERAK_LABELS}
    if GERAK_DIR.is_dir():
        for folder in GERAK_DIR.iterdir():
            if folder.is_dir() and LABEL_RE.match(folder.name):
                stats[folder.name] = len(list(folder.glob("*.json")))
    return stats


@app.get("/api/rekam")
def record_stats():
    return jsonify(stats=gerak_stats())


@app.post("/api/rekam")
def record_save():
    data = request.get_json(silent=True) or {}
    label = str(data.get("label", "")).upper()
    frames = data.get("frames")
    if not LABEL_RE.match(label) or not isinstance(frames, list) or not frames:
        abort(400, "Data rekaman tidak valid.")
    person = re.sub(r"[^A-Za-z0-9_-]", "", str(data.get("person", "")))[:30] or "anonim"
    folder = GERAK_DIR / label
    folder.mkdir(parents=True, exist_ok=True)
    name = f"{time.strftime('%Y%m%d-%H%M%S')}-{int(time.time() * 1000) % 1000:03d}-{person}.json"
    record = {
        "label": label,
        "person": person,
        "width": data.get("width"),
        "height": data.get("height"),
        "duration_ms": data.get("duration_ms"),
        "frames": frames,
    }
    (folder / name).write_text(json.dumps(record), encoding="utf-8")
    return jsonify(saved=name, stats=gerak_stats())


@app.delete("/api/rekam/terakhir/<label>")
def record_delete_last(label):
    label = label.upper()
    if not LABEL_RE.match(label):
        abort(400)
    files = sorted((GERAK_DIR / label).glob("*.json"))
    if not files:
        abort(404, "Belum ada rekaman.")
    files[-1].unlink()
    return jsonify(deleted=files[-1].name, stats=gerak_stats())


@app.route("/belajar")
def learn():
    return render_template("learn.html", letters=load_letters())


@app.route("/tentang")
def about():
    return render_template("about.html")


if __name__ == "__main__":
    app.run(debug=True)
