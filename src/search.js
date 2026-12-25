import { PRODUCTS } from "./products.js";
import { NUMBER_WORDS, LATIN_FRACTIONS, combine } from "./nlu/numbers.js";
import { setBrands } from "./nlu/quality.js";
import { coilLength, soldBy } from "./measure.js";

// ---- Text → canonical form, so typed text, voice text and the data all look alike.
// '½"' / "half inch" / "1/2 inch" / "அரை இஞ்ச்"  →  "0.5 inch"
// "50ml" / "fifty ml" / "50 மில்லி"              →  "50 ml"

const NUMW = NUMBER_WORDS;

// multi-word or fraction words, longest first
const PHRASES = [
  ["one and a half", "1.5"], ["one and half", "1.5"], ["ஒன்றரை", "1.5"], ["ஒன்னரை", "1.5"], ["இரண்டரை", "2.5"], ["ரெண்டரை", "2.5"],
  ["three fourths", "0.75"], ["three fourth", "0.75"], ["three quarters", "0.75"], ["three quarter", "0.75"],
  ["முக்கால்", "0.75"], ["முக்கா", "0.75"], ["half", "0.5"], ["அரை", "0.5"], ["quarter", "0.25"], ["கால்", "0.25"],
  ...LATIN_FRACTIONS,
  ["square mm", "sqmm"], ["sq mm", "sqmm"], ["square millimeter", "sqmm"], ["sq", "sqmm"], ["சதுர மில்லிமீட்டர்", "sqmm"], ["சதுர", "sqmm"],
].map(([p, r]) => [p.split(" "), r]);

const UNIT = {
  inch: "inch", inches: "inch", இஞ்ச்: "inch", இன்ச்: "inch", இஞ்சு: "inch", இன்ச்சு: "inch",
  ft: "ft", feet: "ft", foot: "ft", அடி: "ft",
  mm: "mm", millimeter: "mm", millimetre: "mm", மில்லிமீட்டர்: "mm",
  ml: "ml", millilitre: "ml", milliliter: "ml", மில்லி: "ml", மிலி: "ml", எம்எல்: "ml",
  litre: "l", liter: "l", litres: "l", liters: "l", ltr: "l", லிட்டர்: "l",
  watt: "w", watts: "w", வாட்: "w", வாட்ஸ்: "w",
  amp: "a", amps: "a", ampere: "a", ஆம்ப்: "a", ஆம்ப்ஸ்: "a", ஆம்பியர்: "a",
  kg: "kg", kgs: "kg", kilo: "kg", கிலோ: "kg",
  gm: "g", gram: "g", grams: "g", கிராம்: "g",
  meter: "m", metre: "m", meters: "m", metres: "m", மீட்டர்: "m",
};
export const UNITS = new Set(["inch", "ft", "mm", "sqmm", "ml", "l", "w", "a", "kg", "g", "m"]);
const LONG_UNITS = new Set(["inch", "ft", "mm", "sqmm", "ml", "kg"]); // units that can't be ordinary words

const FR = { "½": 0.5, "¼": 0.25, "¾": 0.75 };
const fmt = n => String(+(+n).toFixed(3));
export const isNum = t => /^\d+(\.\d+)?$/.test(t);

// opts.keepQty: don't fold "2 அரை" into 2.5; in a bill it means 2 × ½ (nlu/parse.js)
export function canon(s, opts = {}) {
  let t = String(s || "").toLowerCase().normalize("NFC");
  t = t.replace(/(\d+)?\s*([½¼¾])/g, (m, i, f) => ` ${fmt(+(i || 0) + FR[f])} `);
  t = t.replace(/(\d+)\s+(\d+)\s*\/\s*(\d+)/g, (m, i, a, b) => ` ${fmt(+i + a / b)} `);
  t = t.replace(/(\d+)\s*\/\s*(\d+)/g, (m, a, b) => ` ${fmt(a / b)} `);
  t = t.replace(/(\d)\s*(″|"|”|'')/g, "$1 inch ").replace(/(\d)\s*(′|'|’)/g, "$1 ft ");
  t = t.replace(/(\d)(?=[^\d\s.,])/g, "$1 ").replace(/([^\d\s.,])(?=\d)/g, "$1 ");
  t = t.replace(/(\d)\.(?=\d)/g, "$1§").replace(/[^\p{L}\p{M}\p{N}§\s]/gu, " ").replace(/§/g, ".");
  const tk = t.split(/\s+/).filter(Boolean).map(w => (isNum(w) ? fmt(w) : w));

  const out = [];
  for (let i = 0; i < tk.length; i++) {
    const ph = PHRASES.find(([p]) => p.every((w, j) => tk[i + j] === w));
    if (ph) { out.push(ph[1]); i += ph[0].length - 1; continue; }
    if (tk[i] in NUMW) {
      let n = null;
      for (; i < tk.length && tk[i] in NUMW; i++) {
        const v = NUMW[tk[i]], c = combine(n, v);
        if (c == null) { out.push(String(n)); n = v; } else n = c;
      }
      i--; out.push(String(n)); continue;
    }
    // "foot" / "அடி" is a measure only after a number, and never in "foot valve": "one foot valve" is one valve
    const word = (tk[i] === "foot" || tk[i] === "அடி") && (!isNum(out[out.length - 1] || "") || /^(valve|வால்வ)/.test(tk[i + 1] || ""));
    out.push(word ? tk[i] : UNIT[tk[i]] || tk[i]);
  }
  // "1 and 0.5" / "1 0.5" → 1.5,  "1 point 5" → 1.5
  for (let i = 0; i < out.length - 1; i++) {
    const a = out[i], b = out[i + 1], c = out[i + 2];
    if (isNum(a) && (b === "point" || b === "பாயிண்ட்") && /^\d+$/.test(c || "")) out.splice(i, 3, fmt(`${a}.${c}`));
    else if (/^\d+$/.test(a) && b === "and" && isNum(c || "") && +c < 1) out.splice(i, 3, fmt(+a + +c));
    else if (!opts.keepQty && /^\d+$/.test(a) && a !== "0" && ["0.5", "0.25", "0.75"].includes(b)) out.splice(i, 2, fmt(+a + +b));
  }
  return out.join(" ");
}

// Drop sizes ("0.5 inch", "50 ml", "16 a") so the product name can be scored on its own.
export function stripSize(c) {
  const tk = c.split(" ");
  return tk.filter((t, i) => !isNum(t) && !LONG_UNITS.has(t) && !(UNITS.has(t) && i > 0 && isNum(tk[i - 1]))).join(" ");
}
const sizeTokens = c => {
  const tk = c.split(" ");
  return tk.filter((t, i) => isNum(t) || LONG_UNITS.has(t) || (UNITS.has(t) && i > 0 && isNum(tk[i - 1]))).join(" ");
};

// ---- Fuzzy scoring (same rules as before)
function lev(a, b) {
  a = [...a]; b = [...b]; const m = a.length, n = b.length; if (!m) return n; if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, i) => i);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[n];
}
export const sim = (a, b) => 1 - lev(a, b) / Math.max([...a].length, [...b].length);

function nameScore(q, keys) {
  if (!q) return 0;
  let best = 0; const qt = q.split(" ");
  for (const k of keys) {
    let s = 0;
    if (k === q) s = 100;
    // q is the start of a word in k (typing in progress), or k is a whole word/phrase in q — not a fragment inside a word
    else if ((" " + k).includes(" " + q) || (" " + q + " ").includes(" " + k + " ")) {
      const r = Math.min(k.length, q.length) / Math.max(k.length, q.length); s = 60 + 30 * r;
    } else {
      const kt = k.split(" "); let tot = 0;
      for (const t of qt) { let m = 0; for (const u of kt) m = Math.max(m, sim(t, u)); tot += m; }
      s = 70 * (tot / qt.length);
    }
    if (s > best) best = s;
  }
  return best;
}

// Is the name really this product? The whole name, a word of it, or a long name with a slip
// of the tongue. Two names that merely sound alike ("paint" / "plug point") are not.
function isSafe(q, keys) {
  return !!q && keys.some(k => k === q || (" " + k).includes(" " + q) || (" " + q + " ").includes(" " + k + " ")
    || ([...k].length >= 6 && [...q].length >= 6 && sim(q, k) >= 0.78));
}
// "2 pin plug" is not a 3-pin plug: the number belongs to the name, though stripSize() drops it
export const isPin = t => /^(pins?|பின்)$/.test(t || "");
const pinsIn = c => c.split(" ").filter((t, i, a) => isNum(t) && isPin(a[i + 1]));
const singular = q => q.replace(/\b([a-z]{2,}[^s\s])s\b/g, "$1"); // "20 pipes"

// ---- Pipe sizes: farm pipe is asked for in inches and its fittings are marked in mm.
// The pairs come from the sheet's own PVC pipe rows: "PVC Agri Pipe 2 inch (63mm)".
const sizesIn = c => [...c.matchAll(/(\d+(?:\.\d+)?) (mm|inch)\b/g)].map(m => ({ n: m[1], u: m[2] }));
function pipePairs(products) {
  const mm = new Map(), inch = new Map();
  for (const p of products) {
    const name = `${list(p.n)[0]} ${p.sub || ""}`;
    if (!/\bpvc\b.*\bpipe\b/i.test(name)) continue;
    for (const t of [list(p.n)[0], ...(p.v || []).map(v => v.v)]) {
      const s = sizesIn(canon(t)), a = s.filter(x => x.u === "inch"), b = s.filter(x => x.u === "mm");
      if (a.length === 1 && b.length === 1 && !mm.has(b[0].n) && !inch.has(a[0].n)) { mm.set(b[0].n, a[0].n); inch.set(a[0].n, b[0].n); }
    }
  }
  return { mm, inch };
}
// "2.5 inch to 2 inch", "75x63" → "2.5 x 2 inch", "75 x 63"
const joinX = c => c.replace(/(^| )(\d+(?:\.\d+)?)(?: (?:mm|inch))? (?:x|to|by|into|டு|டூ|பை) (?=\d)/g, "$1$2 x ");
// Everything a size label can be called, in both measures: { keys, nums, has, eq }
function bothSizes(label, pairs) {
  const c = joinX(canon(label)), two = c.match(/(\d+(?:\.\d+)?) x (\d+(?:\.\d+)?) (mm|inch)\b/);
  const other = { mm: "inch", inch: "mm" }, swap = (n, u) => pairs[u].get(n);
  if (two) {
    const [, a, b, u] = two, a2 = swap(a, u), b2 = swap(b, u), forms = (x, y, w) => [`${x} x ${y} ${w}`, `${x} x ${y}`, `${x} ${w} ${y} ${w}`];
    const ok = a2 && b2;
    return { keys: [...forms(a, b, u), ...(ok ? forms(a2, b2, other[u]) : [])], nums: [], eq: ok ? `${a2} x ${b2} ${other[u]}` : "",
      has: [`${a} ${u}`, `${b} ${u}`, ...(ok ? [`${a2} ${other[u]}`, `${b2} ${other[u]}`] : [])], ends: true };
  }
  const s = sizesIn(c);
  if (s.length !== 1) return { keys: [], nums: [], has: s.map(x => `${x.n} ${x.u}`), eq: "" };
  const n = swap(s[0].n, s[0].u), u = other[s[0].u];
  return { keys: n ? [`${n} ${u}`] : [], nums: n ? [n] : [], has: [`${s[0].n} ${s[0].u}`, ...(n ? [`${n} ${u}`] : [])], eq: n ? `${n} ${u}` : "" };
}

// ---- Index
const list = x => (x == null ? [] : Array.isArray(x) ? x : [x]);
const uniq = a => [...new Set(a.filter(Boolean))];
export const hash = s => { let h = 5381; for (const ch of String(s)) h = (h * 33 + ch.codePointAt(0)) >>> 0; return h.toString(36); };

const paid = n => (n > 0 ? n : undefined); // an empty price or 0 is "no price yet"
const build = (products, words = []) => {
 const pairs = pipePairs(products), none = { mm: new Map(), inch: new Map() };
 setBrands(products.flatMap(p => [p.brand, ...(p.v || []).map(v => v.brand)]).filter(Boolean));
 return products.map((p, i) => {
  const names = list(p.n), tas = list(p.ta);
  const taught = words.filter(w => w.targetId === (p.id || names[0])); // local names learned in the shop (learn.js)
  // "Rawl plug / gitti (pack)" counts as the full text and as each part, with or without the brackets
  const all = [...names, ...tas, ...list(p.a), ...taught.map(w => w.phrase)]
    .flatMap(s => [s, s.replace(/\(.*?\)/g, " ")])
    .flatMap(s => [s, ...s.split(/\s+\/\s+|\s*[·;]\s*/)]);
  const vars = (p.v && p.v.length ? p.v : [{}]).map(v => {
    const full = uniq([v.v, ...list(v.ta), ...list(v.a)].map(canon));
    // a number alone also picks the size: "elbow 1" → 1", "solvent 50" → 50 ml
    const nums = uniq(full.map(f => (f.match(/^(\d+(?:\.\d+)?) [a-z]+$/) || [])[1]));
    const z = bothSizes(v.v || "", p.c === "plumbing" ? pairs : none), id = v.id || p.vid || "", u = v.u ?? p.u, by = soldBy(u), last = p.last || {};
    return { id, label: v.v || "", ta: list(v.ta)[0] || "", s: v.s ?? p.s, b: v.b ?? p.b, p: paid(v.p ?? p.p), u,
      img: v.img || p.img || "", color: v.color || "", full: uniq([...full, ...z.keys]), nums: uniq([...nums, ...z.nums]), has: z.has, eq: z.eq, ends: z.ends,
      note: v.note || p.note || "", brand: v.brand || p.brand || "",
      // how it's sold: by metre / foot / kilo, or a coil with a loose metre price
      by, len: by === "coil" ? coilLength(v.v, names[0], v.spec || p.spec, u) : 0, lp: paid(v.lp ?? p.lp), last: last[id] || null, lastLoose: last[id + "~m"] || null };
  });
  // a reducer has two sizes; one of them alone picks it only when no other reducer has it
  vars.filter(v => v.ends).forEach(v => v.has.forEach(h => { if (vars.filter(x => x.has.includes(h)).length === 1) { v.full.push(h); v.nums.push(h.split(" ")[0]); } }));
  return {
    i, id: p.id || "", sub: p.sub || "", taught, sellCount: p.sellCount || 0, c: p.c, name: names[0], ta: tas[0] || "", names, tas, vars, img: p.img || "",
    multi: vars.length > 1, own: ` ${canon(names[0])} ${canon(tas[0] || "")} `,
    keys: uniq(all.map(s => stripSize(canon(s)))), pins: uniq(all.flatMap(s => pinsIn(canon(s)))),
  };
 });
};

// The product list in use: products.js for local dev, replaced by Firestore's list when it loads
let source = PRODUCTS, words = [];
export let ITEMS = build(PRODUCTS);
export function setProducts(products) { source = products; ITEMS = build(source, words); }
export function setLearnedWords(list) { words = list; ITEMS = build(source, words); }
// The list is rebuilt whenever something is learned or sold, so compare by id, not by object
export const keyOf = it => it.id || it.name;
export const sameItem = (a, b) => !!a && !!b && keyOf(a) === keyOf(b);
export const findItem = id => ITEMS.find(it => keyOf(it) === id) || null;

function matchVariant(qc, it) {
  if (!it.vars[0].label) return null;
  const pq = ` ${joinX(qc)} `; let best = null;
  it.vars.forEach((v, vi) => {
    for (const k of v.full) if (pq.includes(` ${k} `) && (!best || best.w < 2 + k.length / 100)) best = { vi, k, w: 2 + k.length / 100 };
    for (const k of v.nums) if (pq.includes(` ${k} `) && (!best || best.w < 1 + k.length / 100)) best = { vi, k, w: 1 + k.length / 100 };
  });
  if (best) return best;
  const w = it.taught.find(t => t.variantId && pq.includes(` ${t.phrase} `)); // a name learned for one size
  const vi = w ? it.vars.findIndex(v => v.id === w.variantId) : -1;
  return vi >= 0 ? { vi, k: "", w: 1 } : null;
}
// Only a size, for an item already on the screen: "முக்கால்", "2 inch" → its place in it.vars, or null
export function sizeIn(text, it) {
  const c = canon(text), m = matchVariant(c, it);
  return m && m.k && !stripSize(` ${joinX(c)} `.replace(` ${m.k} `, " ").trim()) ? m.vi : null;
}

/*
  Returns matches, best first: { it, vi, s, missing, safe, said }
    safe     the name really is this product; false = only sounds a bit like it
    said     the size as it was asked, when the label has it in the other measure ("2 inch" for 63mm)
    vi       index of the variant the query named, or null if it named none
    missing  a size the query asked for that this product doesn't have ("10 w")
*/
export function search(query, cat = "all") {
  const qc = joinX(canon(query));
  if (!qc) return ITEMS.filter(it => cat === "all" || it.c === cat).map(it => ({ it, vi: it.multi ? null : 0, s: 0, missing: "", safe: true }));
  const qn = stripSize(qc), score = (q, keys) => { const one = singular(q); return Math.max(nameScore(q, keys), one !== q ? nameScore(one, keys) : 0); };
  const safeFor = (q, keys) => isSafe(q, keys) || isSafe(singular(q), keys);
  const out = [], pin = pinsIn(qc)[0];
  for (const it of ITEMS) {
    if (cat !== "all" && it.c !== cat) continue;
    const vm = matchVariant(qc, it);
    let s = score(qn, it.keys), missing = "", rest = "";
    if (vm) {
      rest = stripSize((vm.k ? ` ${qc} `.replace(` ${vm.k} `, " ") : qc).trim());
      s = Math.max(s, score(rest, it.keys));
      s = rest ? s + 12 : 55; // only a size was said ("50 ml"): show everything that comes in it
    } else if (it.vars[0].label) {
      missing = sizeTokens(qc);
      if (sizesIn(qc).some(z => it.vars.some(v => v.has.includes(`${z.n} ${z.u}`)))) missing = ""; // several have it: she picks
    }
    const said = vm && it.vars[vm.vi].eq && sizesIn(vm.k).length && !canon(it.vars[vm.vi].label).includes(vm.k) ? it.vars[vm.vi].eq : "";
    let noPin = "";
    if (pin && it.pins.includes(pin)) { // "3 pin socket" → "Socket 6A 3-Pin"
      noPin = qn.split(" ").filter(t => !isPin(t)).join(" ");
      s = Math.max(s, noPin ? score(noPin, it.keys) : 0) + 5;
    } else if (pin && it.pins.length) s -= 15;
    if (s < 38) continue;
    const safe = (vm && !rest) || safeFor(qn, it.keys) || (!!vm && safeFor(rest, it.keys)) || safeFor(noPin, it.keys);
    out.push({ it, vi: vm ? vm.vi : it.multi ? null : 0, s, missing, safe, said });
  }
  // the same score: first the one whose own name has the word ("bend" → Long Bend, not elbow's "L bend"), then the best seller
  const word = ` ${singular(qn)} `, own = r => (r.it.keys.includes(word.trim()) ? 2 : 0) + (r.it.own.includes(word) ? 1 : 0);
  return out.sort((a, b) => b.safe - a.safe || b.s - a.s || own(b) - own(a) || b.it.sellCount - a.it.sellCount);
}

export const topScore = q => { const r = search(q)[0]; return r ? (r.safe ? r.s + 100 : r.s) : -1; };
