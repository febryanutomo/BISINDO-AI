import json
import sys
import time
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from sklearn.metrics import accuracy_score, classification_report, confusion_matrix
from sklearn.model_selection import train_test_split
from sklearn.neural_network import MLPClassifier
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

ROOT = Path(__file__).resolve().parent
DATA = ROOT / "data"
MAX_HANDS = 2
N_POINTS = 21


def feature_columns(df):
    cols = sorted((c for c in df.columns if c.startswith("f") and c[1:].isdigit()), key=lambda c: int(c[1:]))
    return ["num_hands"] + cols


def read_csv(path):
    if not path.exists():
        sys.exit(f"File {path} belum ada. Jalankan extract_landmarks.py dulu.")
    return pd.read_csv(path)


def mirror(X, n_coords):
    X = X.copy()
    pts = X[:, 1:].reshape(-1, MAX_HANDS, N_POINTS, n_coords)
    pts[..., 0] *= -1
    two = X[:, 0] >= 2
    pts[two] = pts[two][:, ::-1]
    X[:, 1:] = pts.reshape(len(X), -1)
    return X


def export_json(pipe, features, n_coords, path):
    scaler, mlp = pipe.named_steps["standardscaler"], pipe.named_steps["mlpclassifier"]
    data = {
        "features": features,
        "n_coords": n_coords,
        "classes": mlp.classes_.tolist(),
        "scaler_mean": scaler.mean_.round(6).tolist(),
        "scaler_scale": scaler.scale_.round(6).tolist(),
        "activation": mlp.activation,
        "weights": [w.round(6).tolist() for w in mlp.coefs_],
        "biases": [b.round(6).tolist() for b in mlp.intercepts_],
    }
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data), encoding="utf-8")


def main():
    train_df = read_csv(DATA / "landmarks_train.csv")
    val_df = read_csv(DATA / "landmarks_val.csv")
    features = feature_columns(train_df)
    n_coords = (len(features) - 1) // (MAX_HANDS * N_POINTS)
    print(f"Fitur: {len(features) - 1} angka ({'x, y, z' if n_coords == 3 else 'x, y'}) + num_hands")

    for extra in sorted(DATA.glob("extra_*.csv")):
        df = pd.read_csv(extra)
        if len(df) < 10:
            print(f"[lewati] {extra.name}: isinya cuma {len(df)} baris (folder fotonya mungkin belum ada)")
            continue
        if feature_columns(df) != features:
            print(f"[lewati] {extra.name}: jumlah fiturnya beda, ekstrak ulang dengan script terbaru")
            continue
        tr, va = train_test_split(df, test_size=0.2, random_state=42)
        train_df = pd.concat([train_df, tr], ignore_index=True)
        val_df = pd.concat([val_df, va], ignore_index=True)
        print(f"Data tambahan {extra.name}: {len(tr)} train, {len(va)} val (label {df['label'].iloc[0]})")

    X_train = train_df[features].to_numpy(dtype=np.float32)
    y_train = train_df["label"].to_numpy()
    X_val = val_df[features].to_numpy(dtype=np.float32)
    y_val = val_df["label"].to_numpy()
    print(f"Data train: {len(X_train)} contoh | data val: {len(X_val)} contoh | {len(set(y_train))} kelas")
    X_train = np.vstack([X_train, mirror(X_train, n_coords)])
    y_train = np.concatenate([y_train, y_train])
    print(f"Setelah ditambah versi cermin: {len(X_train)} contoh train\n")

    model = make_pipeline(
        StandardScaler(),
        MLPClassifier(
            hidden_layer_sizes=(256, 128),
            max_iter=500,
            early_stopping=True,
            random_state=42,
        ),
    )

    start = time.time()
    model.fit(X_train, y_train)
    print(f"Training selesai dalam {time.time() - start:.1f} detik")

    pred = model.predict(X_val)
    acc = accuracy_score(y_val, pred)
    acc_mirror = accuracy_score(y_val, model.predict(mirror(X_val, n_coords)))
    print(f"\nAKURASI di data val: {acc * 100:.2f}%  (val dicerminkan: {acc_mirror * 100:.2f}%)\n")
    print(classification_report(y_val, pred, digits=3, zero_division=0))

    labels = model.classes_
    cm = confusion_matrix(y_val, pred, labels=labels)
    np.fill_diagonal(cm, 0)
    pairs = sorted(
        ((cm[i, j], labels[i], labels[j]) for i in range(len(labels)) for j in range(len(labels)) if cm[i, j]),
        reverse=True,
    )[:5]
    if pairs:
        print("Paling sering tertukar (asli -> tebakan model):")
        for n, a, b in pairs:
            print(f"  {a} -> {b}: {n} kali")

    pkl_path = ROOT / "models" / "bisindo_mlp.pkl"
    pkl_path.parent.mkdir(exist_ok=True)
    joblib.dump(model, pkl_path)
    json_path = ROOT / "static" / "model" / "bisindo_mlp.json"
    export_json(model, features, n_coords, json_path)
    print(f"\nModel disimpan:\n  {pkl_path}\n  {json_path}")


if __name__ == "__main__":
    main()
