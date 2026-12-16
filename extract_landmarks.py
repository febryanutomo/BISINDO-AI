import argparse
import csv
import sys
import time
import urllib.request
from pathlib import Path

import cv2
import mediapipe as mp
import numpy as np
from mediapipe.tasks.python import BaseOptions, vision

ROOT = Path(__file__).resolve().parent
IMAGES = ROOT / "dataset" / "bisindo" / "images"
OUT_DIR = ROOT / "data"
MODEL = ROOT / "models" / "hand_landmarker.task"
MODEL_URLS = [
    "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task",
    "https://huggingface.co/litert-community/MediaPipe-HandLandmarker-Full/resolve/main/hand_landmarker.task",
]
MAX_HANDS = 2
N_POINTS = 21
N_COORDS = 3
N_FEATURES = MAX_HANDS * N_POINTS * N_COORDS
IMG_EXT = {".jpg", ".jpeg", ".png", ".webp"}
HEADER = ["label", "num_hands"] + [f"f{i}" for i in range(N_FEATURES)] + ["file"]


def download_model():
    if MODEL.exists():
        return
    MODEL.parent.mkdir(parents=True, exist_ok=True)
    for url in MODEL_URLS:
        try:
            print(f"Mengunduh model MediaPipe dari {url} ...")
            urllib.request.urlretrieve(url, MODEL)
            print("Model tersimpan di", MODEL)
            return
        except Exception as err:
            print("  gagal:", err)
    sys.exit("Model tidak bisa diunduh. Cek koneksi internet lalu jalankan lagi.")


def read_image(path):
    try:
        data = np.fromfile(str(path), dtype=np.uint8)
        img = cv2.imdecode(data, cv2.IMREAD_COLOR)
    except Exception:
        return None
    if img is None:
        return None
    return cv2.cvtColor(img, cv2.COLOR_BGR2RGB)


def to_features(hand_landmarks, width, height):
    hands = [
        np.array([[p.x * width, p.y * height, p.z * width] for p in hand], dtype=np.float32)
        for hand in hand_landmarks
    ][:MAX_HANDS]
    hands.sort(key=lambda h: h[0, 0])

    all_pts = np.concatenate(hands, axis=0)
    center = all_pts.mean(axis=0)
    scale = np.abs(all_pts[:, :2] - center[:2]).max()
    if scale < 1e-6:
        scale = 1.0

    feats = np.zeros((MAX_HANDS, N_POINTS, N_COORDS), dtype=np.float32)
    for i, h in enumerate(hands):
        feats[i] = (h - center) / scale
    return feats.reshape(-1)


def detect(detector, path):
    rgb = read_image(path)
    if rgb is None:
        return None
    image = mp.Image(image_format=mp.ImageFormat.SRGB, data=np.ascontiguousarray(rgb))
    result = detector.detect(image)
    if not result.hand_landmarks:
        return None
    n = min(len(result.hand_landmarks), MAX_HANDS)
    return n, to_features(result.hand_landmarks, rgb.shape[1], rgb.shape[0])


def write_rows(writer, detector, label, files, base, one_hand=False):
    found = 0
    for f in files:
        out = detect(detector, f)
        if out is None:
            continue
        n, feats = out
        if one_hand and n > 1:
            continue
        writer.writerow([label, n] + [f"{v:.6f}" for v in feats] + [f.relative_to(base).as_posix()])
        found += 1
    return found


def process_split(detector, split):
    split_dir = IMAGES / split
    if not split_dir.exists():
        print(f"[lewati] folder {split_dir} tidak ada")
        return
    out_path = OUT_DIR / f"landmarks_{split}.csv"
    total = ok = 0
    with open(out_path, "w", newline="", encoding="utf-8") as fh:
        writer = csv.writer(fh)
        writer.writerow(HEADER)
        for letter_dir in sorted(p for p in split_dir.iterdir() if p.is_dir()):
            files = sorted(p for p in letter_dir.iterdir() if p.suffix.lower() in IMG_EXT)
            found = write_rows(writer, detector, letter_dir.name, files, IMAGES)
            total += len(files)
            ok += found
            print(f"  {split}/{letter_dir.name}: {found}/{len(files)} foto terdeteksi tangan")
    pct = (ok / total * 100) if total else 0
    print(f"[{split}] selesai: {ok}/{total} foto terpakai ({pct:.1f}%) -> {out_path}\n")


def process_extra(detector, folders, label):
    paths = [Path(f) if Path(f).is_absolute() else ROOT / f for f in folders]
    missing = [str(p) for p in paths if not p.is_dir()]
    if missing:
        sys.exit("Folder tidak ketemu:\n  " + "\n  ".join(missing))
    out_path = OUT_DIR / f"extra_{label}.csv"
    total = found = 0
    with open(out_path, "w", newline="", encoding="utf-8") as fh:
        writer = csv.writer(fh)
        writer.writerow(HEADER)
        for folder in paths:
            files = sorted(p for p in folder.rglob("*") if p.suffix.lower() in IMG_EXT)
            print(f"Memproses {len(files)} foto di {folder.name} sebagai label {label} ...")
            n = write_rows(writer, detector, label, files, folder, one_hand=True)
            print(f"  {folder.name}: {n}/{len(files)} foto terpakai")
            total += len(files)
            found += n
    print(f"[{label}] selesai: {found}/{total} foto terpakai -> {out_path}\n")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--folder", nargs="+", help="satu atau beberapa folder foto tambahan")
    parser.add_argument("--label", help="label untuk folder tambahan: SPASI (kepalan) atau BUKAN (bukan huruf)")
    args = parser.parse_args()
    if bool(args.folder) != bool(args.label):
        sys.exit("--folder dan --label harus dipakai bersamaan.")
    if not args.folder and not IMAGES.exists():
        sys.exit(f"Folder dataset tidak ketemu: {IMAGES}")

    download_model()
    OUT_DIR.mkdir(exist_ok=True)
    options = vision.HandLandmarkerOptions(
        base_options=BaseOptions(model_asset_path=str(MODEL)),
        running_mode=vision.RunningMode.IMAGE,
        num_hands=MAX_HANDS,
        min_hand_detection_confidence=0.3,
    )
    start = time.time()
    with vision.HandLandmarker.create_from_options(options) as detector:
        if args.folder:
            process_extra(detector, args.folder, args.label.upper())
        else:
            for split in ("train", "val"):
                process_split(detector, split)
    print(f"Total waktu: {time.time() - start:.0f} detik")


if __name__ == "__main__":
    main()
