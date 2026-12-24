import "./camera.css";
import { ITEMS, findItem } from "./search.js";
import { log } from "./db.js";
import { learned } from "./learn.js";
import { lookOf, rankPhoto } from "./vision/match.js";
import { lookAt, wakeEye } from "./vision/eye.js";
import { productImage } from "./icons.js";

/*
  "What is this?" for someone who doesn't know the products: point the phone at the
  part, tap once, tap the picture that matches. Each tap teaches the app.
    known barcode  → its card opens by itself
    a shop item    → 3 picture cards, "show others", or "say its name"
    anything else  → "not in our shop" and no cards; the same two buttons still help
  Photos stay in this tab's memory and are gone when the camera closes.
*/
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
let hooks = {}, stream = null, scanner = null, poll = null, seen = null, ranked = [], page = 0, run = 0;

export function initCamera(h) {
  hooks = h; // { picked(it, vi, seen), sayName(seen), say(key) }
  $("camBtn").onclick = open;
  $("camClose").onclick = close;
  $("camShot").onclick = shoot;
  $("camFile").onchange = async e => {
    const f = e.target.files[0]; e.target.value = "";
    if (!f) return;
    try { const b = await createImageBitmap(f); read(square(b, b.width, b.height, 1), b); }
    catch (err) { log("warn", "photo: " + err.message); }
  };
  $("camMore").onclick = () => { page = (page + 1) * 3 < Math.min(ranked.length, 12) ? page + 1 : 0; status(WHICH); cards(); };
  $("camAgain").onclick = open;
  $("camName").onclick = () => { const s = seen; close(); hooks.sayName(s); };
  $("camCards").addEventListener("click", e => {
    const b = e.target.closest("[data-id]"); if (!b) return;
    const it = findItem(b.dataset.id), s = seen; close();
    if (it) hooks.picked(it, it.multi ? null : 0, s);
  });
  addEventListener("popstate", () => { if (!$("cam").hidden) close(true); }); // the phone's Back button
  document.addEventListener("visibilitychange", () => { if (document.hidden && stream) close(); });
}

const status = t => ($("camStatus").textContent = t);
const WHICH = "எது இது? தொடுங்கள் · Which one is it? Tap it";
const LOOKING = "பார்க்கிறேன்… · Looking…";

async function open() {
  const me = ++run;
  hooks.quiet && hooks.quiet();
  if ($("cam").hidden) { try { history.pushState({ cam: 1 }, ""); } catch (e) {} }
  $("cam").hidden = false; document.body.classList.add("cam-open");
  $("camLive").hidden = false; $("camFound").hidden = true; seen = null;
  status("பொருளை கட்டத்துக்குள் வையுங்கள் · Put the item inside the square");
  // the first time this fetches the model (about 27 MB); after that it is on the phone
  wakeEye(p => { if (p < 1 && me === run && !$("cam").hidden) status(`முதல் தடவை மட்டும் தயாராகுது… ${Math.round(p * 100)}% · Getting ready, first time only`); })
    .then(() => { if (me === run && !$("camLive").hidden) status("பொருளை கட்டத்துக்குள் வையுங்கள் · Put the item inside the square"); })
    .catch(e => log("warn", "eye: " + e.message));
  try {
    stop();
    const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment", width: { ideal: 1280 }, height: { ideal: 960 } }, audio: false });
    if (me !== run) { s.getTracks().forEach(t => t.stop()); return; }
    stream = s; $("camVideo").srcObject = s; await $("camVideo").play();
    if ("BarcodeDetector" in window) {
      scanner = scanner || new window.BarcodeDetector();
      poll = setInterval(async () => { const c = await codeIn($("camVideo")); if (c && me === run && learned.codes.has(c) && !$("camLive").hidden) known(c); }, 700);
    }
  } catch (e) {
    // no permission, or no camera API: the phone's own camera app works the same way
    if (me === run) $("camFile").click();
  }
}

async function codeIn(src) { try { return scanner ? ((await scanner.detect(src))[0] || {}).rawValue || "" : ""; } catch (e) { return ""; } }

function known(code) {
  const c = learned.codes.get(code), it = c && findItem(c.targetId);
  if (!it) return false;
  const vi = c.variantId ? it.vars.findIndex(v => v.id === c.variantId) : -1;
  close();
  hooks.picked(it, vi >= 0 ? vi : it.multi ? null : 0, null);
  return true;
}

// the middle square of the picture, as framed on the screen
function square(src, w, h, part) {
  const side = Math.min(w, h) * part, c = document.createElement("canvas"); c.width = c.height = 448;
  c.getContext("2d").drawImage(src, (w - side) / 2, (h - side) / 2, side, side, 0, 0, 448, 448);
  return c;
}
function shoot() {
  const v = $("camVideo");
  if (!v.videoWidth) { $("camFile").click(); return; }
  read(square(v, v.videoWidth, v.videoHeight, 0.86), v);
}

async function read(pic, whole) {
  const me = run;
  hooks.tick && hooks.tick();
  const code = await codeIn(whole);
  $("camLive").hidden = true; $("camFound").hidden = false;
  $("camPic").src = pic.toDataURL("image/jpeg", 0.7);
  stop();
  if (code && known(code)) return;
  seen = { look: null, code }; ranked = []; page = 0;
  $("camCards").innerHTML = ""; $("camMore").hidden = true; status(LOOKING);
  try {
    const raw = await lookAt(pic);
    if (me !== run) return;
    seen.look = lookOf(raw);
    const { list, inShop } = rankPhoto(raw, ITEMS, learned.looks);
    ranked = list;
    if (inShop) { status(WHICH); cards(); hooks.say("whichOne"); return; }
    page = -1; $("camMore").hidden = !ranked.length; // "show others" starts at the nearest guesses
    status("இது நம்ம கடையில இல்ல · Not in our shop"); hooks.say("notInShop");
  } catch (e) {
    log("warn", "look: " + e.message);
    if (me !== run) return;
    status("பெயர் சொல்லுங்கள், தேடித் தருகிறேன் · Say its name and I'll find it"); hooks.say("sayItsName");
  }
}

function cards() {
  $("camMore").hidden = ranked.length <= 3;
  $("camCards").innerHTML = ranked.slice(page * 3, page * 3 + 3).map(({ it }) => {
    const shelves = [...new Set(it.vars.map(v => v.s).filter(Boolean))].join(", ");
    return `<button class="cam-card" data-id="${esc(it.id || it.name)}">${productImage(it.img || it.vars[0].img, "pic") || `<span class="pic"></span>`}
      <b>${esc(it.ta || it.name)}</b><small>${esc(it.name)}${shelves ? ` · அலமாரி ${esc(shelves)}` : ""}</small></button>`;
  }).join("");
}

function stop() {
  clearInterval(poll); poll = null;
  if (stream) stream.getTracks().forEach(t => t.stop());
  stream = null; $("camVideo").srcObject = null;
}
function close(fromBack) {
  run++; stop(); seen = null;
  $("cam").hidden = true; document.body.classList.remove("cam-open"); $("camPic").removeAttribute("src");
  if (fromBack !== true && history.state && history.state.cam) history.back();
}
