import { defineConfig } from "vite";
import { readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { gzipSync } from "node:zlib";
import { join, relative, resolve } from "node:path";

const pkg = JSON.parse(readFileSync("package.json", "utf8"));
const version = `${pkg.version}+${new Date().toISOString().slice(0, 16).replace(/[-:T]/g, "")}`;

// The image model's runtime (onnxruntime-web), gzipped: 15 MB → 4 MB on the phone's data.
// Taken from node_modules so it always matches the installed version.
const ortVersion = JSON.parse(readFileSync("node_modules/onnxruntime-web/package.json", "utf8")).version;
const ORT_FILE = `ort-${ortVersion}.bin`;
const MODEL = "public/vision/" + readdirSync("public/vision").find(f => /^model-\d+\.bin$/.test(f));
function visionRuntime() {
  const pack = () => gzipSync(readFileSync("node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm"), { level: 9 });
  let kept = null;
  return {
    name: "kadai-vision",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (!req.url.split("?")[0].endsWith("/vision/" + ORT_FILE)) return next();
        res.setHeader("Content-Type", "application/octet-stream"); res.end(kept = kept || pack());
      });
    },
    generateBundle(_, bundle) {
      for (const f of Object.keys(bundle)) if (/ort-wasm.*\.wasm$/.test(f)) delete bundle[f]; // the unzipped copy isn't needed
      if (!this.environment || this.environment.name === "client") this.emitFile({ type: "asset", fileName: "vision/" + ORT_FILE, source: pack() });
    },
  };
}

/*
  Writes dist/sw.js after the build. It stores every file of the build on the
  phone when the app is first opened, then serves them from the phone, so the
  app opens with no internet. A new build changes the file list, so the phone
  picks up the new version the next time it's opened online.
*/
function serviceWorker() {
  return {
    name: "kadai-sw",
    apply: "build",
    closeBundle() {
      const dist = resolve("dist");
      const walk = d => readdirSync(d).flatMap(f => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]));
      const files = walk(dist).map(f => relative(dist, f).replace(/\\/g, "/")).filter(f => f !== "sw.js" && !/(^|\/)\./.test(f) && !f.startsWith("vision/")).sort();
      const hash = createHash("sha256");
      for (const f of files) hash.update(f).update(readFileSync(join(dist, f)));
      const src = readFileSync("src/sw-template.js", "utf8")
        .replace("__CACHE__", JSON.stringify("kadai-" + hash.digest("hex").slice(0, 12)))
        .replace("__FILES__", JSON.stringify(["./", ...files]))
        .replace("__VISION_FILES__", JSON.stringify(readdirSync(join(dist, "vision")).map(f => "vision/" + f)))
        .replace("__FONT_CSS__", JSON.stringify((readFileSync(join(dist, "index.html"), "utf8").match(/https:\/\/fonts\.googleapis\.com\/css2[^"]+/) || [""])[0].replace(/&amp;/g, "&")));
      writeFileSync(join(dist, "sw.js"), src);
    },
  };
}

export default defineConfig({
  base: "./", // relative paths, so the built site works from any folder
  define: { __APP_VERSION__: JSON.stringify(version), __ORT_FILE__: JSON.stringify(ORT_FILE), __VISION_BYTES__: statSync(MODEL).size + 3_800_000 },
  build: {
    chunkSizeWarningLimit: 800, // Firebase is ~650 kB; the service worker keeps it on the phone
    rollupOptions: { input: { main: resolve("index.html"), admin: resolve("admin.html") } },
  },
  worker: { format: "es", plugins: () => [visionRuntime()] },
  optimizeDeps: { exclude: ["onnxruntime-web"] },
  plugins: [visionRuntime(), serviceWorker()],
  test: {
    include: ["tests/**/*.test.js"],
    env: { VITE_FB_API_KEY: "", VITE_FB_PROJECT_ID: "" }, // tests never reach the shop's real data, even with a .env
  },
});
