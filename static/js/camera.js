export async function startCamera(video) {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error("Kamera tidak tersedia. Buka lewat http://127.0.0.1:5000 di Google Chrome.");
  }
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: "user" },
    audio: false,
  });
  video.srcObject = stream;
  try {
    await video.play();
  } catch (error) {
    stopCamera(video, stream);
    throw error;
  }
  return stream;
}

export function stopCamera(video, stream) {
  stream?.getTracks().forEach((track) => track.stop());
  video.srcObject = null;
}

export function cameraErrorMessage(error) {
  const messages = {
    NotAllowedError: "Izin kamera ditolak. Klik ikon di kiri alamat web, izinkan kamera, lalu coba lagi.",
    NotFoundError: "Kamera tidak ditemukan. Pastikan webcam terpasang.",
    NotReadableError: "Kamera sedang dipakai aplikasi lain. Tutup aplikasi itu, lalu coba lagi.",
  };
  return messages[error.name] || error.message || "Kamera gagal dinyalakan.";
}
