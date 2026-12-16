const MODEL_URL = "/static/model/bisindo_mlp.json";
const MAX_HANDS = 2;
const N_POINTS = 21;

export async function loadClassifier() {
  const response = await fetch(MODEL_URL, { cache: "no-cache" });
  if (!response.ok) throw new Error(`Model tidak ditemukan (${response.status}). Jalankan train_model.py dulu.`);
  const model = await response.json();

  const nCoords = model.n_coords ?? (model.features.length - 1) / (MAX_HANDS * N_POINTS);
  return {
    classes: model.classes,
    nFeatures: model.features.length - 1,
    predict: (hands, width, height) => predict(model, toFeatures(hands, width, height, nCoords)),
  };
}

export function toFeatures(hands, width, height, nCoords = 3) {
  const list = hands
    .slice(0, MAX_HANDS)
    .map((hand) => hand.map((p) => [p.x * width, p.y * height, (p.z ?? 0) * width]))
    .sort((a, b) => a[0][0] - b[0][0]);

  const all = list.flat();
  const center = [0, 0, 0];
  for (const p of all) for (let c = 0; c < 3; c++) center[c] += p[c];
  for (let c = 0; c < 3; c++) center[c] /= all.length;

  let scale = 0;
  for (const [x, y] of all) scale = Math.max(scale, Math.abs(x - center[0]), Math.abs(y - center[1]));
  if (scale < 1e-6) scale = 1;

  const feats = new Float32Array(1 + MAX_HANDS * N_POINTS * nCoords);
  feats[0] = list.length;
  list.forEach((hand, h) => {
    hand.forEach((p, i) => {
      const k = 1 + (h * N_POINTS + i) * nCoords;
      for (let c = 0; c < nCoords; c++) feats[k + c] = (p[c] - center[c]) / scale;
    });
  });
  return feats;
}

function predict(model, feats) {
  let h = Array.from(feats, (v, i) => (v - model.scaler_mean[i]) / model.scaler_scale[i]);
  const last = model.weights.length - 1;

  model.weights.forEach((W, layer) => {
    const out = model.biases[layer].slice();
    for (let i = 0; i < h.length; i++) {
      const v = h[i];
      if (v === 0) continue;
      const row = W[i];
      for (let j = 0; j < out.length; j++) out[j] += v * row[j];
    }
    h = layer < last ? out.map((v) => (v > 0 ? v : 0)) : out;
  });

  const max = Math.max(...h);
  const exp = h.map((v) => Math.exp(v - max));
  const sum = exp.reduce((a, b) => a + b, 0);
  let best = 0;
  for (let i = 1; i < exp.length; i++) if (exp[i] > exp[best]) best = i;
  return { label: model.classes[best], confidence: exp[best] / sum };
}
