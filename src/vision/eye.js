/*
  The app's eye: a square picture in, 512 numbers out. The model and its runtime
  (about 11 MB) are fetched the first time the camera is used and then kept on the
  phone (sw-template.js). Photos are never stored or sent anywhere.
*/
const base = new URL(import.meta.env.BASE_URL, location.href).href;
const FILES = { model: base + "vision/model-1.bin", runtime: base + "vision/" + __ORT_FILE__, total: 10_840_000 };
const MEAN = [0.48145466, 0.4578275, 0.40821073], STD = [0.26862954, 0.26130258, 0.27577711];

let worker = null, next = 1, progress = null;
const waiting = new Map();
function send(msg, transfer) {
  if (!worker) {
    worker = new Worker(new URL("./worker.js", import.meta.url), { type: "module" });
    worker.onmessage = e => {
      if (e.data.progress !== undefined) { progress && progress(e.data.progress); return; }
      const w = waiting.get(e.data.id); waiting.delete(e.data.id);
      if (w) e.data.error ? w.no(new Error(e.data.error)) : w.yes(e.data.look);
    };
    worker.onerror = e => { waiting.forEach(w => w.no(new Error(e.message || "worker"))); waiting.clear(); worker = null; };
  }
  return new Promise((yes, no) => { const id = next++; waiting.set(id, { yes, no }); worker.postMessage({ id, files: FILES, ...msg }, transfer || []); });
}
export const wakeEye = onProgress => { progress = onProgress; return send({}); };

export function lookAt(square) { // a square canvas
  const c = document.createElement("canvas"); c.width = c.height = 224;
  const g = c.getContext("2d", { willReadFrequently: true });
  g.fillStyle = "#fff"; g.fillRect(0, 0, 224, 224);
  g.imageSmoothingQuality = "high"; g.drawImage(square, 0, 0, 224, 224);
  const d = g.getImageData(0, 0, 224, 224).data, px = new Float32Array(3 * 224 * 224), n = 224 * 224;
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) px[k * n + i] = (d[i * 4 + k] / 255 - MEAN[k]) / STD[k];
  return send({ pixels: px }, [px.buffer]);
}
