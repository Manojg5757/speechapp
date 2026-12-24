/* Service worker template. vite.config.js fills in CACHE and FILES and writes dist/sw.js. */
const CACHE = __CACHE__;
const FILES = __FILES__;
const FONTS = "kadai-fonts";
const VISION = "kadai-vision"; // the camera's model: fetched once, kept across app updates
const VISION_FILES = __VISION_FILES__;
const FONT_CSS = __FONT_CSS__;

// Best effort: keep the font too, so Tamil text looks the same offline
async function saveFonts() {
  try {
    const c = await caches.open(FONTS), res = await fetch(FONT_CSS);
    if (!res.ok) return;
    const css = await res.clone().text();
    await c.put(FONT_CSS, res);
    const urls = [...css.matchAll(/url\((https:[^)]+)\)/g)].map(m => m[1]);
    await Promise.all(urls.map(u => fetch(u).then(r => r.ok && c.put(u, r)).catch(() => {})));
  } catch (e) {}
}

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES))
    .then(() => (FONT_CSS ? saveFonts() : null))
    .then(() => self.skipWaiting()));
});

self.addEventListener("activate", e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== CACHE && k !== FONTS && k !== VISION).map(k => caches.delete(k))))
    .then(() => caches.open(VISION)) // an older model is never used again: give the phone its space back
    .then(async c => { for (const r of await c.keys()) if (!VISION_FILES.some(f => r.url.endsWith("/" + f))) await c.delete(r); })
    .then(() => self.clients.claim()));
});

self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  // Google Fonts (the Tamil-friendly font): keep a copy, refresh it when online
  if (/^fonts\.(googleapis|gstatic)\.com$/.test(url.hostname)) {
    e.respondWith(caches.open(FONTS).then(async c => {
      const hit = await c.match(req);
      const net = fetch(req).then(r => { if (r.ok || r.type === "opaque") c.put(req, r.clone()); return r; }).catch(() => hit);
      return hit || net;
    }));
    return;
  }
  // Everything else from other sites (Firebase, Google sign-in) goes straight to the network
  if (url.origin !== self.location.origin) return;

  // The camera's model (its file names carry the version): keep it after the first download
  if (url.pathname.includes("/vision/")) {
    e.respondWith(caches.open(VISION).then(async c => {
      const hit = await c.match(req, { ignoreVary: true });
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok) e.waitUntil(c.put(req, res.clone()).catch(() => {}));
      return res;
    }));
    return;
  }

  // The app's own files: from the phone first, so it opens instantly and offline
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    const page = req.mode === "navigate";
    // ignoreVary: scripts load with `crossorigin`, and a "Vary: Origin" header would make them miss
    const opts = { ignoreSearch: true, ignoreVary: true };
    const hit = await c.match(req, opts) ||
      (page && (await c.match(url.pathname.endsWith("/") ? "./" : "./index.html", opts)));
    if (hit) return hit;
    try { return await fetch(req); }
    catch (err) { return (page && (await c.match("./index.html", opts))) || Response.error(); }
  })());
});
