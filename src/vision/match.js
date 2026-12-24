import TYPES from "../types.json";
import BASE from "./base.json";

/*
  Which product is in the photo? Pure maths, no DOM (tested in tests/vision.test.js).

  The model (src/vision/worker.js) turns a photo into 512 numbers, its "look". Similar
  things get similar looks. We compare with, strongest first:
    1. looks learned in this shop (each time someone taps the right card)
    2. the catalogue photos the app ships with, one kind of part each
    3. words ("a pvc pipe elbow"): weak, only fills the empty places
  base.json is made by scripts/vision/make-base.py.
*/
const bytes = b64 => Uint8Array.from(atob(b64), c => c.charCodeAt(0));
const N = BASE.dim;
const rows = b64 => { const a = new Int8Array(bytes(b64).buffer); return Array.from({ length: a.length / N }, (_, i) => unit(a.subarray(i * N, (i + 1) * N))); };
export function unit(v) { let s = 0; for (const x of v) s += x * x; s = Math.sqrt(s) || 1; return Float32Array.from(v, x => x / s); }
export const dot = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };

const MEAN = new Float32Array(bytes(BASE.mean).buffer), TEXT = rows(BASE.text), PHOTOS = rows(BASE.photos);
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

export const SURE = 0.5;      // a learned look this close is almost always the same item
export const SAME = 0.97;     // the same photo again: nothing new to learn
const WORD = 0.12;            // how much the word guess counts

// raw model output + products + learned looks (Map: product id → looks) → [{ it, s, learned }], best first
export function rankPhoto(raw, items, looks = new Map()) {
  const u = unit(raw), q = lookOf(raw), type = {};
  TEXT.forEach((t, i) => (type[BASE.types[i]] = (WORD * (dot(u, t) - BASE.offset[i])) / BASE.sd));
  PHOTOS.forEach((p, i) => { const k = BASE.photoTypes[i]; type[k] = Math.max(type[k] ?? -1, dot(q, p)); });
  return items.map(it => {
    const mine = looks.get(it.id || it.name) || [];
    const best = mine.length ? Math.max(...mine.map(l => dot(q, l))) : -1;
    const guess = type[typeOf(it)] ?? -0.5;
    // a learned look is worth more than a guess of the same size
    return { it, s: Math.max(best > 0.25 ? best + 0.1 : -1, guess), learned: best >= SURE };
  }).sort((a, b) => b.s - a.s || (b.it.sellCount || 0) - (a.it.sellCount || 0));
}
