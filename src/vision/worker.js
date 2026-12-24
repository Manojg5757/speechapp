// Runs the image model off the main thread, so buttons and speech never freeze.
import * as ort from "onnxruntime-web/wasm";

let session = null;
async function file(url, onBytes) {
  const res = await fetch(url);
  if (!res.ok || /text\/html/.test(res.headers.get("content-type") || "")) throw new Error(`${url}: ${res.status}`);
  const parts = [], rd = res.body.getReader();
  for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); onBytes(value.length); }
  let blob = new Blob(parts);
  const head = new Uint8Array(await blob.slice(0, 2).arrayBuffer());
  // the files are gzipped; some servers unzip them on the way
  if (head[0] === 0x1f && head[1] === 0x8b) blob = await new Response(blob.stream().pipeThrough(new DecompressionStream("gzip"))).blob();
  return blob.arrayBuffer();
}
async function load({ model, runtime, total }) {
  let got = 0;
  const step = n => { got += n; postMessage({ progress: Math.min(1, got / total) }); };
  const [m, w] = await Promise.all([file(model, step), file(runtime, step)]);
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.wasmBinary = w;
  session = await ort.InferenceSession.create(new Uint8Array(m), { executionProviders: ["wasm"] });
}
let loading = null;
onmessage = async e => {
  const { id, files, pixels, side } = e.data;
  try {
    await (loading = loading || load(files));
    if (!pixels) return postMessage({ id, ok: true });
    const out = await session.run({ pixel_values: new ort.Tensor("float32", pixels, [1, 3, side, side]) });
    postMessage({ id, look: out.image_embeds.data });
  } catch (err) { loading = null; postMessage({ id, error: String(err.message || err) }); }
};
