import { defineConfig } from "vite";
import { readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join, relative, resolve } from "node:path";

const pkg = JSON.parse(readFileSync("package.json", "utf8"));
const version = `${pkg.version}+${new Date().toISOString().slice(0, 16).replace(/[-:T]/g, "")}`;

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
      const files = walk(dist).map(f => relative(dist, f).replace(/\\/g, "/")).filter(f => f !== "sw.js" && !/(^|\/)\./.test(f)).sort();
      const hash = createHash("sha256");
      for (const f of files) hash.update(f).update(readFileSync(join(dist, f)));
      const src = readFileSync("src/sw-template.js", "utf8")
        .replace("__CACHE__", JSON.stringify("kadai-" + hash.digest("hex").slice(0, 12)))
        .replace("__FILES__", JSON.stringify(["./", ...files]))
        .replace("__FONT_CSS__", JSON.stringify((readFileSync(join(dist, "index.html"), "utf8").match(/https:\/\/fonts\.googleapis\.com\/css2[^"]+/) || [""])[0].replace(/&amp;/g, "&")));
      writeFileSync(join(dist, "sw.js"), src);
    },
  };
}

export default defineConfig({
  base: "./", // relative paths, so the built site works from any folder
  define: { __APP_VERSION__: JSON.stringify(version) },
  build: {
    chunkSizeWarningLimit: 800, // Firebase is ~650 kB; the service worker keeps it on the phone
    rollupOptions: { input: { main: resolve("index.html"), admin: resolve("admin.html") } },
  },
  plugins: [serviceWorker()],
  test: {
    include: ["tests/**/*.test.js"],
  },
});
