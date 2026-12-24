import { arrayRemove, arrayUnion, collection, doc, increment, onSnapshot, setDoc } from "firebase/firestore";
import { db, hasFirebase, log } from "./db.js";
import { canon, stripSize, hash } from "./search.js";
import { dot, packLook, unpackLook, LOOKS, SAME } from "./vision/match.js";
import { NOISE } from "./nlu/parse.js";
import { splitQuality } from "./nlu/quality.js";

/*
  What the app has learned in this shop. One collection, `aliases`, so the security
  rules already allow it. Kinds of doc:
    w-…     word     { phrase, targetId, variantId?, count }     a local name for a product
    bc-…    barcode  { code, targetId, variantId?, count }
    look2-… look2    { targetId, ex: [{ v, at }] }               what the item looks like (numbers, not photos)
    ask-…   asked    { targetId, n: { "size:2 inch": 4, "want:good": 2, "word:…": 1 } }
  The 2 is the camera model's version: looks made by another model ("look", version 1)
  mean nothing to this one, so they are left alone and not used.
  Undo switches a word or barcode off (off: true); nothing is deleted.
  Without Firebase (local dev) it is kept in this browser.
*/
const KEEP = 12; // looks per product
const LOOK = "look" + LOOKS;
let docs = new Map(), listener = null, seen = "";
export const learned = { words: [], codes: new Map(), looks: new Map(), asked: new Map() };

function rebuild() {
  learned.words = []; learned.codes.clear(); learned.looks.clear(); learned.asked.clear();
  for (const d of docs.values()) {
    if (d.off || !(d.count > 0 || d.ex || d.n)) continue;
    if (d.type === "word") learned.words.push(d);
    else if (d.type === "barcode") learned.codes.set(d.code, d);
    else if (d.type === LOOK) learned.looks.set(d.targetId, (d.ex || []).map(x => unpackLook(x.v)));
    else if (d.type === "asked") learned.asked.set(d.targetId, d.n || {});
  }
  const now = JSON.stringify(learned.words.map(w => [w.phrase, w.targetId, w.variantId, w.count]).sort());
  if (now !== seen) { seen = now; listener && listener(learned.words); }
}

const LOCAL = "learnedLocal";
export function watchLearned(onWords) {
  listener = onWords;
  if (!hasFirebase) {
    try { docs = new Map(JSON.parse(localStorage.getItem(LOCAL) || "[]")); } catch (e) {}
    rebuild(); return;
  }
  onSnapshot(collection(db, "aliases"), s => { docs = new Map(s.docs.map(d => [d.id, d.data()])); rebuild(); },
    e => log("warn", "learned: " + e.code));
}

// Written to Firestore; in local dev the same change is made to the copy in this browser
function write(id, data, local) {
  if (hasFirebase) { setDoc(doc(db, "aliases", id), { ...data, lastAt: Date.now() }, { merge: true }).catch(e => log("error", "learn: " + (e.code || e.message))); return; }
  docs.set(id, local(docs.get(id) || {})); rebuild();
  try { localStorage.setItem(LOCAL, JSON.stringify([...docs])); } catch (e) {}
}

// "ரெண்டு நல்ல தண்ணி பைப் 2 inch" → "தண்ணி பைப்": only the name is worth remembering
export function nameOnly(text) {
  const tk = canon(splitQuality(text).rest || text, { keepQty: true }).split(" ").filter(w => !NOISE.has(w));
  const n = stripSize(tk.join(" ")).trim();
  return n.length >= 2 && n.split(" ").length <= 5 ? n : "";
}

function counted(id, data) { // a word or a barcode: count it, and hand back its Undo
  write(id, { ...data, off: false, count: increment(1) }, d => ({ ...d, ...data, off: false, count: (d.count || 0) + 1 }));
  const before = (docs.get(id) || {}).count || 0;
  return () => write(id, { count: increment(-1) }, d => ({ ...d, count: Math.max(0, (d.count || before) - 1) }));
}
export function learnWord(text, productId, variantId) {
  const phrase = nameOnly(text);
  if (!phrase || !productId) return null;
  return counted(`w-${hash(phrase)}-${hash(productId)}`, { type: "word", phrase, targetId: productId, variantId: variantId || null });
}
export function learnCode(code, productId, variantId) {
  if (!/^[\w-]{6,40}$/.test(code || "") || !productId) return null;
  return counted("bc-" + code, { type: "barcode", code, targetId: productId, variantId: variantId || null });
}
export function learnLook(look, productId) {
  if (!look || !productId) return null;
  const id = `${LOOK}-${productId}`, have = learned.looks.get(productId) || [];
  if (have.some(l => dot(l, look) > SAME)) return null;
  const x = { v: packLook(look), at: Date.now() }, base = { type: LOOK, targetId: productId };
  const old = (docs.get(id) || {}).ex || [];
  write(id, { ...base, ex: arrayUnion(x) }, d => ({ ...d, ...base, ex: [...(d.ex || []), x].slice(-KEEP) }));
  if (hasFirebase && old.length >= KEEP) write(id, { ex: arrayRemove(...old.slice(0, old.length - KEEP + 1)) });
  return () => write(id, { ex: arrayRemove(x) }, d => ({ ...d, ex: (d.ex || []).filter(y => y.v !== x.v) }));
}

// Every request teaches what people want of an item: sizes, qualities, and words said with it
const field = s => String(s).slice(0, 40).replace(/[.~*/[\]`]/g, "_");
export function countAsked(productId, keys) {
  const ks = [...new Set(keys.filter(Boolean).map(field))].slice(0, 8);
  if (!productId || !ks.length) return;
  const base = { type: "asked", targetId: productId };
  write("ask-" + productId, { ...base, n: Object.fromEntries(ks.map(k => [k, increment(1)])) },
    d => { const n = { ...(d.n || {}) }; ks.forEach(k => (n[k] = (n[k] || 0) + 1)); return { ...d, ...base, n }; });
}
// The size asked for most (at least 3 times): marked ★ on the card
export function mostAsked(productId) {
  const n = learned.asked.get(productId) || {};
  const [k, c] = Object.entries(n).filter(([x]) => x.startsWith("have:")).sort((a, b) => b[1] - a[1])[0] || [];
  return c >= 3 ? k.slice(5) : "";
}
export const askedField = field;
