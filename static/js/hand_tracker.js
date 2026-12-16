const VERSION = "0.10.35";
const LIBRARY = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${VERSION}`;
const MODEL_URLS = [
  "https://huggingface.co/litert-community/MediaPipe-HandLandmarker-Full/resolve/main/hand_landmarker.task",
  "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task",
];

const BONES = [
  [0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12], [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20], [0, 17],
];

export async function createHandTracker() {
  const { FilesetResolver, HandLandmarker } = await import(`${LIBRARY}/vision_bundle.mjs`);
  const fileset = await FilesetResolver.forVisionTasks(`${LIBRARY}/wasm`);

  let lastError;
  for (const modelAssetPath of MODEL_URLS) {
    try {
      return await HandLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetPath, delegate: "CPU" },
        runningMode: "VIDEO",
        numHands: 2,

        minHandDetectionConfidence: 0.3,
        minHandPresenceConfidence: 0.3,
      });
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError;
}

export function drawHands(canvas, hands) {
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const size = canvas.width / 320;

  for (const points of hands) {
    const x = (i) => points[i].x * canvas.width;
    const y = (i) => points[i].y * canvas.height;

    ctx.strokeStyle = "#22d3ee";
    ctx.lineWidth = size;
    ctx.beginPath();
    for (const [a, b] of BONES) {
      ctx.moveTo(x(a), y(a));
      ctx.lineTo(x(b), y(b));
    }
    ctx.stroke();

    ctx.fillStyle = "#ffffff";
    for (let i = 0; i < points.length; i++) {
      ctx.beginPath();
      ctx.arc(x(i), y(i), size * 1.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}
