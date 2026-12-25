import "./style.css";
import { CATS } from "./products.js";
import { ITEMS, findItem, keyOf, search, topScore, setLearnedWords, setProducts } from "./search.js";
import { hasFirebase, onUser, signInQuietly, askToJoin, signOut, watchProducts, catchErrors, log } from "./db.js";
import { phoneCode, deviceName } from "./phone.js";
import { fromDoc } from "./productDocs.js";
import { goesWith, noteOf } from "./advice.js";
import { speak, speakNext, speechText, hasTamilVoice, line, voicesReady } from "./speak.js";
import { productImage } from "./icons.js";
import { CREDITS } from "./credits.js";
import { action, billIds, feedback, initCounter, startCounter, handleVoice, addFromCard, pickVariant, beep, typeHere } from "./counter.js";
import { initCamera } from "./camera.js";
import { addPage, startPages, syncPages } from "./pages.js";
import { learnCode, learnLook, learnWord, mostAsked, watchLearned } from "./learn.js";

catchErrors();
const $ = id => document.getElementById(id);
let cat = "all", speakOn = true, lastSpoken = "", timer;
let shown = null, picked = null; // result on the big card, and the variant tapped on it
try { if (localStorage.getItem("speakOn") === "0") speakOn = false; } catch (e) {}

const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const rupee = n => (typeof n === "number" ? "₹" + n.toLocaleString("en-IN") : "₹—");
const has = n => n !== undefined && n !== null && n !== ""; // shelf or box may not be filled in yet
const catOf = c => CATS[c] || { ta: c, en: c, color: "var(--hw)" }; // a new category typed in the sheet
const priceRange = vs => {
  const ps = vs.map(v => v.p).filter(n => typeof n === "number");
  if (!ps.length) return "";
  const lo = Math.min(...ps), hi = Math.max(...ps);
  return lo === hi ? rupee(lo) : `${rupee(lo)}–${rupee(hi).slice(1)}`;
};
const ICON_SAY = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9H4z"/><path d="M16.5 8.5a5 5 0 0 1 0 7"/></svg>`;

// ---- Teaching: a photo or a word the app didn't know, waiting for its product. The next
// card shown gets a "this is it" button; one tap and the app knows it from then on.
let teach = null; // { look, code, phrase, until }
const teaching = () => (teach && Date.now() < teach.until ? teach : (teach = null));
const askTeach = t => { teach = { ...t, until: Date.now() + 3 * 60000 }; };
const teachBtn = () => {
  const t = teaching(); if (!t) return "";
  return `<button class="teach" id="teachBtn">✓ இதுதான் அது<small>This is it: ${t.phrase ? `“${esc(t.phrase)}”` : "the item in the photo"}</small></button>`;
};
function learnFrom(t, it, vi) {
  const id = keyOf(it), vid = vi != null && it.multi ? it.vars[vi].id : null;
  const undos = [learnLook(t.look, id), learnCode(t.code, id, vid), learnWord(t.phrase, id, vid)].filter(Boolean);
  if (!undos.length) return;
  feedback();
  action(`நினைவில் வெச்சுட்டேன்: ${it.ta || it.name}`, () => undos.forEach(u => u()));
}
// Open one product's card (not a search)
function showItem(it, vi, missing = "") {
  if (!onItem()) homeScroll = scrollY;
  typed(); $("q").value = it.name + (vi != null && it.vars[vi].label ? " " + it.vars[vi].label : "");
  lastSpoken = ""; picked = null; shown = { it, vi, s: 100, missing };
  $("best").innerHTML = bestCard(shown); $("list").innerHTML = ""; $("moreTitle").hidden = true;
  showPage(true); window.scrollTo(0, 0);
}

// ---- Two pages: home (pictures of everything) and one item. Back always goes home.
let homeScroll = 0;
const onItem = () => document.body.classList.contains("on-item");
function showPage(item) {
  document.body.classList.toggle("on-item", item); syncPages();
}
function goHome() {
  typed(); $("q").value = ""; lastSpoken = ""; setHint();
  render(false); window.scrollTo(0, homeScroll);
}

// A picture, or the first letter of the name when the sheet has no picture for it
const picture = (it, v, cls) => productImage(v ? v.img : it.img, cls, v && v.color) || `<span class="${cls} letter" aria-hidden="true">${esc(firstLetter(it.ta || it.name))}</span>`;
const firstLetter = s => (String(s).match(/\p{L}\p{M}*/u) || [""])[0];

function bestCard(r) {
  const { it } = r, c = catOf(it.c), vi = picked ?? r.vi, v = vi != null ? it.vars[vi] : null;
  const vs = it.vars, one = k => (v || vs.every(x => x[k] === vs[0][k]) ? (v || vs[0])[k] : undefined); // the same for every size?
  const top = mostAsked(keyOf(it)); // ★ = asked for most
  const shelf = one("s"), box = one("b"), price = v ? v.p || (v.last && v.last.price) : null;
  const others = [...it.names.slice(1), ...it.tas.slice(1)].slice(0, 4);
  const place = (ta, en, n) => (has(n) ? `<div><span class="k">${ta}<small>${en}</small></span><span class="v">${esc(n)}</span></div>` : "");

  return `<article class="label" style="--cat:${c.color}">
  <div class="label-top">${picture(it, v, "pic")}
   <div class="label-text"><h3 class="pname">${esc(it.ta || it.name)}${v && v.label ? ` <span class="vbadge">${esc(v.label)}${bothWays(v)}</span>` : ""}</h3>
   <span class="pta">${esc(it.name)}</span></div></div>
  ${r.missing && vi == null ? `<p class="miss"><b>${esc(r.missing.toUpperCase())}</b> இல்ல. இது இருக்கு:<small>We don't have that size. We have these:</small></p>` : ""}
  ${it.multi ? `<div class="vars"><span class="k">எந்த அளவு? தொடுங்க<small>Which size? Tap one</small></span><div class="vchips${vs.some(x => (x.label + bothWays(x)).length > 7) ? " wide" : ""}">${vs.map((x, i) =>
    `<button class="vchip" data-vi="${i}" aria-pressed="${i === vi}"><span>${x.label && x.label === top ? "★ " : ""}${x.color ? `<i class="swatch" style="background:${x.color}"></i>` : ""}${esc(x.label)}${bothWays(x)}</span><small>${rupee(x.p || (x.last && x.last.price))}</small></button>`).join("")}</div></div>` : ""}
  <div class="loc">
   <div class="price"><span class="k">விலை<small>Price</small></span><span class="v${v ? "" : " range"}">${(v ? price && rupee(price) : priceRange(vs)) || "?"}</span><span class="unit">${v && !v.p ? (v.last ? `கடைசியா வித்தது · last sold ${esc(new Date(v.last.at).toLocaleDateString("en-IN", { day: "numeric", month: "short" }))}` : "விலை போடல · no price yet") : esc((v || vs[0]).u || "")}${v && v.lp ? `<br>${rupee(v.lp)} / மீட்டர்` : ""}</span></div>
   ${place("அலமாரி", "Shelf", shelf)}${place("பெட்டி", "Box", box)}
  </div>
  ${teachBtn()}<div class="label-foot"><button class="say" id="sayBtn">${ICON_SAY}<span>கேளுங்க<small>Listen</small></span></button>
   <button class="add-bill" id="addBill">+ பில்லில் சேர்<small>Add to bill</small></button></div>
  ${advice(it, vi)}${others.length ? `<p class="aka"><small>மற்ற பெயர்கள் · Also called</small>${others.map(esc).join(", ")}</p>` : ""}
 </article>`;
}

// One picture to tap: what it looks like, its name, its price
function row(r) {
  const { it } = r, v = r.vi != null ? it.vars[r.vi] : null;
  const price = v ? (v.p ? rupee(v.p) : "") : priceRange(it.vars);
  return `<li><button class="row" data-i="${it.i}" data-vi="${r.vi ?? ""}" style="--cat:${catOf(it.c).color}">
  ${picture(it, v, "tile")}<span class="n">${esc(it.ta || it.name)}${v && v.label ? ` <span class="vtag">${esc(v.label)}</span>` : ""}</span><span class="t">${esc(it.name)}</span>
  ${price ? `<b class="where">${price}</b>` : ""}</button></li>`;
}

// "63mm · 2″": pipe fittings are marked in mm and asked for in inches
const bothWays = v => (v.eq ? ` · ${esc(v.eq.replace(/ inch$/, "″").replace(/ mm$/, "mm"))}` : "");
let goes = []; // what the buttons under the advice add
function advice(it, vi) {
  const note = noteOf(it, vi ?? null);
  goes = goesWith(it, vi ?? null, ITEMS, billIds());
  return (note ? `<p class="advice"><small>வாடிக்கையாளர்கிட்ட சொல்ல · Tell the customer</small>${esc(note)}</p>` : "") +
    (goes.length ? `<div class="goes"><span class="k">இதுவும் வேணுமா?<small>Goes with it</small></span>${goes.map((g, i) => { const v = g.it.vars[g.vi];
      return `<button data-goes="${i}">${productImage(v.img, "thumb", v.color)}<b>${esc(g.it.ta || g.it.name)}${v.label ? ` ${esc(v.label)}` : ""}<small>${esc(g.it.name)} · ${rupee(v.p || (v.last && v.last.price))}</small></b><i>+</i></button>`; }).join("")}</div>` : "");
}

function say(r, force) {
  const vi = picked ?? r.vi, key = `${r.it.i}:${vi}`;
  if (!force && (!speakOn || lastSpoken === key)) return;
  lastSpoken = key;
  const ta = hasTamilVoice();
  speak(speechText(r, picked, ta ? "ta" : "en"), ta);
  if (vi != null) speakNext(noteOf(r.it, vi)); // the mic button stops it
}
const sayLine = (key, ...args) => { const ta = hasTamilVoice(); speak(line(ta ? "ta" : "en", key, ...args), ta); };

function render(speakIt, noted) {
  const raw = $("q").value, items = search(raw, cat).filter(r => r.safe);
  const best = $("best"), list = $("list"), more = $("moreTitle");
  picked = null; showPage(!!raw.trim());
  if (raw.trim() && !items.length) {
    shown = null;
    // not ours, as far as we know. If it is here under another name, she taps it and the app remembers
    const like = search(raw, cat), rest = ITEMS.filter(it => (cat === "all" || it.c === cat) && !like.some(r => r.it === it)).map(it => ({ it, vi: it.multi ? null : 0 }));
    best.innerHTML = `<div class="empty"><b>“${esc(raw)}” நம்மகிட்ட இல்ல.${noted ? " குறிச்சு வச்சுட்டேன்." : ""}</b><small>We don't have this.${noted ? " Noted for the owner." : ""}</small></div>`;
    more.hidden = false; more.innerHTML = "இருந்தா படத்தை தொடுங்க<small>If it is in the shop, tap it</small>";
    list.innerHTML = [...like, ...rest].map(row).join("");
    if (speakIt && !noted && speakOn && lastSpoken !== "nf:" + raw) { lastSpoken = "nf:" + raw; sayLine("notFound", raw.trim()); }
    return;
  }
  if (!raw.trim()) {
    shown = null; best.innerHTML = "";
    more.hidden = false; more.innerHTML = "படத்தை தொடுங்க<small>Tap the picture you want</small>";
    list.innerHTML = items.map(row).join("");
    return;
  }
  shown = items[0]; if (noted && shown.missing) shown.noted = true;
  best.innerHTML = bestCard(shown);
  more.innerHTML = "இதுவா பாருங்க<small>Or is it one of these?</small>"; more.hidden = items.length < 2;
  list.innerHTML = items.slice(1, 6).map(row).join("");
  if (speakIt && shown.s >= 60) say(shown, false);
}

$("best").addEventListener("click", e => {
  if (!shown) return;
  if (e.target.closest("#sayBtn")) { say(shown, true); return; }
  if (e.target.closest("#teachBtn")) {
    const t = teaching(); teach = null;
    if (t) learnFrom(t, shown.it, picked ?? shown.vi);
    $("best").innerHTML = bestCard(shown); say(shown, true); return;
  }
  const g = e.target.closest("[data-goes]");
  if (g) { const x = goes[+g.dataset.goes]; if (x) { addFromCard(x.it, x.vi); $("best").innerHTML = bestCard(shown); } return; }
  if (e.target.closest("#addBill")) { addFromCard(shown.it, picked ?? shown.vi); return; }
  const b = e.target.closest(".vchip"); if (!b) return;
  picked = +b.dataset.vi;
  $("best").innerHTML = bestCard(shown);
  $("addBill").scrollIntoView({ block: "nearest", behavior: "smooth" }); // the next thing to tap
  if (pickVariant(shown.it, picked)) return; // the app had asked "which size?": added to the bill
  say(shown, true);
});

$("q").addEventListener("input", () => { render(false); clearTimeout(timer); timer = setTimeout(() => render(true), 900); });
$("q").addEventListener("keydown", e => {
  if (e.key === "Enter") { e.preventDefault(); clearTimeout(timer); lastSpoken = ""; typed(); heard([$("q").value], "typed"); $("q").blur(); window.scrollTo(0, 0); }
});
$("q").addEventListener("focus", () => document.body.classList.add("typing"));
const typed = () => document.body.classList.remove("typing"); // the box goes away once she has an answer
$("clear").onclick = () => { $("q").value = ""; lastSpoken = ""; render(false); $("q").focus(); };
$("chips").addEventListener("click", e => {
  const b = e.target.closest(".chip"); if (!b) return; cat = b.dataset.cat;
  document.querySelectorAll(".chip").forEach(c => c.setAttribute("aria-pressed", c === b)); render(false);
});
$("list").addEventListener("click", e => {
  const r = e.target.closest(".row"); if (!r) return;
  const it = ITEMS[+r.dataset.i], vi = r.dataset.vi === "" ? null : +r.dataset.vi;
  const t = !shown && $("q").value.trim() ? teaching() : null; // she's showing us what the unknown word means
  if (t) teach = null;
  showItem(it, vi);
  say(shown, true);
  if (t) learnFrom(t, it, vi);
});

const tg = $("speakToggle");
function syncToggle() { tg.setAttribute("aria-pressed", speakOn); }
tg.onclick = () => { speakOn = !speakOn; try { localStorage.setItem("speakOn", speakOn ? "1" : "0"); } catch (e) {} syncToggle(); };
syncToggle();

// What she said (or typed + Enter): the counter acts on bills, credit and Undo;
// anything else is a product to find, as before.
function heard(alts, src) {
  const r = handleVoice(alts, src);
  if (!r) { if (!document.body.classList.contains("choosing")) { $("q").value = ""; render(false); } return; }
  if (r.done) return;
  if (r.unlisted) askTeach({ ...(teaching() || {}), phrase: r.phrase });
  $("q").value = r.miss || r.unlisted ? r.text : bestOf([r.text, ...alts]);
  lastSpoken = "";
  render(!r.miss, r.unlisted || r.noted);
}
// the counter shows a card (to ask "which size?")
function showForCounter(it, vi, missing) {
  showItem(it, vi, missing);
  requestAnimationFrame(() => { const v = document.querySelector("#best .vars") || $("best"); v.scrollIntoView({ block: "center", behavior: "smooth" }); });
}

// ---- Voice: in-app mic (Chrome / Android). Falls back to the keyboard mic if blocked.
let lang = "ta-IN", rec = null, listening = false;
try { if (localStorage.getItem("lang") === "en-IN") lang = "en-IN"; } catch (e) {}
const langBtn = $("lang"), micBtn = $("mic"), micText = $("micText"), hint = $("hint");
const HINT = "தொட்டு, பொருள் பெயர் சொல்லுங்க<small>Tap, then say what you need.</small>";
let hinted = false; // a message she should still see after the mic stops
function setHint(html) { hinted = !!html; hint.innerHTML = html || HINT; document.body.classList.toggle("hinted", hinted); }
function setMic(on) {
  listening = on; document.body.classList.toggle("listening", on);
  micText.innerHTML = on ? "கேட்கிறேன், சொல்லுங்க<small>Listening, please speak</small>" : "பேசுங்க<small>Speak</small>";
}
const syncLang = () => { langBtn.textContent = lang === "ta-IN" ? "தமிழ்" : "English"; };
syncLang();
langBtn.onclick = () => { lang = lang === "ta-IN" ? "en-IN" : "ta-IN"; try { localStorage.setItem("lang", lang); } catch (e) {} syncLang(); };
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;

// Didn't work: say what to do next. Only when there is no mic at all does the keyboard open.
function fallback(msg) {
  setMic(false);
  if (!msg && typeHere()) return;
  if (!msg && onItem()) goHome();
  setHint(msg || "இங்க பேச முடியல. பொருள் பெயரை எழுதுங்க, இல்ல படத்தை தொடுங்க.<small>The mic is blocked. Type the name or tap a picture.</small>");
  if (!msg) $("q").focus();
}
// The recogniser gives several guesses; keep the one that best matches a product (and its size)
function bestOf(alts) {
  let top = alts[0] || "", topS = -1;
  for (const t of alts) { const s = topScore(t); if (s > topS) { topS = s; top = t; } }
  return top;
}
micBtn.onclick = () => {
  if (listening) { try { rec && rec.stop(); } catch (e) {} return; }
  if (!SR) { fallback(); return; }
  try { speechSynthesis.cancel(); } catch (e) {} // don't talk over her
  try {
    rec = new SR(); rec.lang = lang; rec.interimResults = false; rec.maxAlternatives = 5; rec.continuous = false;
    rec.onstart = () => {
      beep();
      setMic(true);
      setHint(lang === "ta-IN" ? "சொல்லுங்க: “எல்போ முக்கால் இஞ்ச்”" : "Say it like this: “solvent 50 ml”"); hinted = false;
    };
    rec.onresult = e => {
      const alts = []; for (let i = 0; i < e.results[0].length; i++) alts.push(e.results[0][i].transcript);
      heard(alts, lang);
    };
    rec.onerror = e => {
      if (e.error === "not-allowed" || e.error === "service-not-allowed" || e.error === "audio-capture") fallback();
      else if (e.error === "no-speech") {
        fallback("எதுவும் கேக்கல. மறுபடி தொட்டு பேசுங்க.<small>I didn't hear anything. Tap and speak again.</small>");
        if (speakOn) sayLine("noSpeech");
      }
      else fallback("மறுபடி தொட்டு பேசுங்க.<small>Tap and speak again.</small>");
    };
    rec.onend = () => {
      if (listening) setMic(false);
      if (!hinted) setHint();
    };
    rec.start();
  } catch (e) { fallback(); }
};

document.querySelectorAll("[data-ic]").forEach(i => (i.innerHTML = productImage(i.dataset.ic, "drawing")));
$("homeBtn").onclick = goHome;
addPage(onItem, goHome); // first, so Back closes the bill or a question before it leaves the item
initCounter({ showItem: showForCounter, goHome, listen: () => micBtn.click() });
initCamera({
  quiet: () => { try { speechSynthesis.cancel(); } catch (e) {} },
  tick: feedback,
  say: key => speakOn && sayLine(key),
  picked: (it, vi, seen) => { showItem(it, vi); say(shown, true); if (seen) learnFrom(seen, it, vi); },
  sayName: seen => { if (seen && (seen.look || seen.code)) askTeach(seen); micBtn.click(); },
});
startPages(() => !$("cam").hidden);
// Room for the bar at the bottom, however tall it is right now
new ResizeObserver(() => document.documentElement.style.setProperty("--dock", $("dock").offsetHeight + "px")).observe($("dock"));

// The product list changes under an open card (a sale, a new word learned): keep the card
function redraw() {
  if (!shown || !$("q").value.trim()) { render(false); return; }
  const it = findItem(keyOf(shown.it)); if (!it) { render(false); return; }
  shown = { ...shown, it }; $("best").innerHTML = bestCard(shown);
}
const learnStart = () => watchLearned(ws => { setLearnedWords(ws); redraw(); });

$("credits").innerHTML = CREDITS.map(c =>
  `<li><a href="${esc(c.page)}" target="_blank" rel="noopener">${esc(c.title)}</a> — ${esc(c.artist)}, ` +
  (c.licenseUrl ? `<a href="${esc(c.licenseUrl)}" target="_blank" rel="noopener">${esc(c.license)}</a>` : esc(c.license)) + `</li>`).join("");

// ---- Products. With Firebase: the live list from Firestore (the phone's saved copy
// when offline). Without .env (local dev): the sample list in products.js.
const listNote = $("listNote");
if (!hasFirebase) {
  $("q").value = "elbow"; render(false);
  startCounter(); learnStart();
  listNote.textContent = "Sample products (no .env). Add the Firebase config to use the shop's list.";
} else {
  setProducts([]); render(false);
  // No login screen: the phone signs in quietly with its own id. The first time, the
  // owner approves this phone in admin.html (one tap); after that it opens straight to
  // the products, also offline.
  let stopProducts = null, retry = null;
  const stopList = () => { if (stopProducts) stopProducts(); stopProducts = null; };
  const MSG = {
    offline: "முதல் தடவை இன்டர்நெட் வேணும். வந்ததும் தானா திறக்கும். · Needs internet the first time. It opens by itself.",
    waiting: "கடை ஓனர் இந்த ஃபோனை ஒரு தடவை அனுமதிக்கணும். அப்புறம் தானா திறக்கும். · The owner allows this phone once. Then it opens by itself.",
  };
  const showGate = (msg, uid) => {
    stopList();
    document.body.classList.add("signed-out");
    $("signin").hidden = false;
    $("signinMsg").textContent = msg;
    $("phoneCode").textContent = uid ? phoneCode(uid) : "";
    $("phoneCodeRow").hidden = !uid;
    listNote.textContent = "";
  };
  let counterOn = false;
  const showProducts = u => {
    if (!counterOn) { counterOn = true; startCounter(); learnStart(); }
    document.body.classList.remove("signed-out");
    $("signin").hidden = true;
    if (stopProducts) return;
    listNote.textContent = "பொருட்கள் வருது… · Loading…";
    stopProducts = watchProducts((docs, fromCache) => {
      clearTimeout(retry);
      setProducts(docs.map(fromDoc).sort((a, b) => a.n.localeCompare(b.n)));
      redraw();
      listNote.textContent = docs.length
        ? `${docs.length} பொருட்கள் · ${docs.length} products${fromCache ? " · சேமித்தவை · saved copy" : ""}`
        : "பொருட்கள் இல்லை · No products yet — the owner adds them in admin.html";
    }, e => {
      stopProducts = null;
      if (e.code !== "permission-denied") return;
      if (!u.isAnonymous) { signOut(); return; } // an old email account that's no longer on the list
      // Not approved yet: ask once, then look again every 20 seconds
      askToJoin(deviceName(navigator.userAgent));
      showGate(MSG.waiting, u.uid);
      clearTimeout(retry);
      retry = setTimeout(() => showProducts(u), 20000);
    });
  };
  const quiet = async () => {
    if (await signInQuietly()) showGate(MSG.offline);
  };
  let currentUserSet = false;
  addEventListener("online", () => { if (!currentUserSet) quiet(); });
  onUser(u => { currentUserSet = !!u; u ? showProducts(u) : quiet(); });
}

// ---- Offline dot: green with internet, grey without. Never a popup.
const dot = $("netDot");
const syncDot = () => { const on = navigator.onLine; dot.classList.toggle("off", !on); dot.title = on ? "இணையம் உள்ளது · Online" : "இணையம் இல்லை · Offline (entries are saved)"; };
addEventListener("online", syncDot); addEventListener("offline", syncDot); syncDot();

// ---- Works with no internet: the service worker keeps the app on the phone
if ("serviceWorker" in navigator && import.meta.env.PROD) {
  addEventListener("load", () => navigator.serviceWorker.register("./sw.js").catch(e => log("warn", "sw: " + e.message)));
}

// ---- Once a day, greet like a son: "வணக்கம் அம்மா! உங்களுக்கு என்ன உதவி வேணும்?"
// Browsers usually block speech until the first tap, so if the greeting can't play
// on load it plays on the first tap instead. It only counts as done once it starts.
const today = new Date().toDateString();
let greeted = false;
try { greeted = localStorage.getItem("greetedOn") === today; } catch (e) {}
if (!greeted && speakOn) {
  setHint(esc(line("ta", "greet"))); hinted = false;
  const done = () => {
    greeted = true; removeEventListener("pointerdown", onTap, true);
    try { localStorage.setItem("greetedOn", today); } catch (e) {}
  };
  const sayGreet = () => { if (greeted || !speakOn) return; const ta = hasTamilVoice(); speak(line(ta ? "ta" : "en", "greet"), ta, done); };
  // tapping the mic or a Speak button means she's already asking — don't talk over it
  const onTap = e => { if (e.target.closest("#mic, #camBtn, #sayBtn, .vchip, .row")) done(); else sayGreet(); };
  addEventListener("pointerdown", onTap, true);
  voicesReady().then(sayGreet);
}
