import TYPES from "../types.json";
import BASE from "./base.json";

/*
  Which product is in the photo? Pure maths, no DOM (tested in tests/vision.test.js).

  The model (src/vision/worker.js) turns a photo into 512 numbers, its "look". Similar
  things get similar looks. We compare with:
    1. looks learned in this shop (each time someone taps the right card): strongest
    2. words ("a pvc pipe elbow"), and the catalogue photos the app ships with
    3. pictures of that very product (a supplier's catalogue…), where there are any:
       tells a conduit elbow from a casing elbow
    4. words for things no hardware shop sells ("a computer mouse"). If the photo is
       nearer to those, or no item is clearly nearer, it is not a shop item.
  base.json is made by scripts/vision/make-base.py. The numbers below were set on
  practice photos and then checked on other ones (CHANGELOG.md, camera model 2).
*/
const bytes = b64 => Uint8Array.from(atob(b64), c => c.charCodeAt(0));
const N = BASE.dim;
const rows = b64 => { const a = new Int8Array(bytes(b64).buffer); return Array.from({ length: a.length / N }, (_, i) => unit(a.subarray(i * N, (i + 1) * N))); };
export function unit(v) { let s = 0; for (const x of v) s += x * x; s = Math.sqrt(s) || 1; return Float32Array.from(v, x => x / s); }
export const dot = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };

const MEAN = new Float32Array(bytes(BASE.mean).buffer), TEXT = rows(BASE.text), PHOTOS = rows(BASE.photos);
const OWN = new Map(); // product id → looks of its own pictures
rows(BASE.items || "").forEach((r, i) => OWN.set(BASE.itemIds[i], [...(OWN.get(BASE.itemIds[i]) || []), r]));
const RE = TYPES.map(t => ({ key: t.key, re: new RegExp(t.re, "i") }));

// The look with what every photo has in common taken away: makes different parts differ
export const lookOf = raw => { const u = unit(raw); return unit(u.map((x, i) => x - MEAN[i])); };

// Kept small for Firestore: 512 whole numbers from −127 to 127, as text (684 letters)
export const packLook = v => { const m = Math.max(...v.map(Math.abs)) || 1; return btoa(String.fromCharCode(...Uint8Array.from(v, x => Math.round((x / m) * 127) & 255))); };
export const unpackLook = s => unit(new Int8Array(bytes(s).buffer));

// "PVC Elbow 90°" → "elbow". The name decides; the subcategory helps when it says nothing.
export function typeOf(it) {
  for (const t of [it.name, it.sub].filter(Boolean)) for (const r of RE) if (r.re.test(t)) return r.key;
  return "";
}

// Looks are only comparable when the same model made them
export const LOOKS = BASE.version;
export const SURE = 0.6;      // a learned look this close is almost always the same item
export const SAME = 0.97;     // the same photo again: nothing new to learn
const CLEAR = 0.012;          // how much nearer an item must be than every "not a shop item" word
const PHOTO = 0.1;            // how much a likeness to a catalogue photo adds
const OWN_PIC = 0.15;         // the same, for the product's own pictures
const CLOSE = 0.03;           // another kind this near to the third card is shown instead of a third one alike
const extra = (likeness, w) => w * Math.max(0, likeness - 0.2);

/*
  raw model output + products + learned looks (Map: product id → looks)
  → { list: [{ it, s, learned }] best first, inShop }
*/
export function rankPhoto(raw, items, looks = new Map()) {
  const u = unit(raw), q = lookOf(raw), type = {}, like = {};
  TEXT.forEach((t, i) => { const k = BASE.types[i]; type[k] = Math.max(type[k] ?? -1, dot(u, t)); });
  PHOTOS.forEach((p, i) => { const k = BASE.photoTypes[i]; like[k] = Math.max(like[k] ?? -1, dot(q, p)); });
  const list = items.map(it => {
    const k = typeOf(it), best = Math.max(-1, ...(looks.get(it.id || it.name) || []).map(l => dot(q, l)));
    const own = Math.max(-1, ...(OWN.get(it.id) || []).map(l => dot(q, l)));
    const guess = k ? type[k] + Math.max(extra(like[k] ?? -1, PHOTO), extra(own, OWN_PIC)) : -1;
    const learned = best >= SURE;
    return { it, s: learned ? 1 + best : guess + extra(best, PHOTO), learned };
  }).sort((a, b) => b.s - a.s || (b.it.sellCount || 0) - (a.it.sellCount || 0));
  // Three of one kind (three sockets) fill the cards: the third goes to the next kind when it is as likely
  const kind = x => typeOf(x.it), [first, , third] = list;
  if (third && list.slice(0, 3).every(x => !x.learned && kind(x) === kind(first))) {
    const i = list.findIndex(x => kind(x) !== kind(first));
    if (i > 0 && third.s - list[i].s < CLOSE) list.splice(2, 0, ...list.splice(i, 1));
  }
  return { list, inShop: !!list.length && (list[0].learned || list[0].s - type.none > CLEAR) };
}
