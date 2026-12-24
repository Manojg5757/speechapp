/*
  The app's eye: a square picture in, 512 numbers out. The model and its runtime
  (about 27 MB) are fetched the first time the camera is used and then kept on the
  phone (sw-template.js). Photos are never stored or sent anywhere.
*/
const base = new URL(import.meta.env.BASE_URL, location.href).href;
const FILES = { model: base + "vision/model-2.bin", runtime: base + "vision/" + __ORT_FILE__, total: __VISION_BYTES__ };
const SIDE = 256; // the model's picture size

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
  const c = document.createElement("canvas"); c.width = c.height = SIDE;
  const g = c.getContext("2d", { willReadFrequently: true });
  g.fillStyle = "#fff"; g.fillRect(0, 0, SIDE, SIDE);
  g.imageSmoothingQuality = "high"; g.drawImage(square, 0, 0, SIDE, SIDE);
  const d = g.getImageData(0, 0, SIDE, SIDE).data, n = SIDE * SIDE, px = new Float32Array(3 * n);
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) px[k * n + i] = d[i * 4 + k] / 127.5 - 1;
  return send({ pixels: px, side: SIDE }, [px.buffer]);
}
