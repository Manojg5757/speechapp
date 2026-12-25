import { canon } from "./search.js";
import { parseCSV } from "./sheet.js";

/*
  Products in two shapes:

  "short" shape, used by products.js, the CSV import and search.js:
    { n, ta, a, c, sub, img, s, b, p, u, v: [{ v, ta, a, s, b, p, u, img, color, mp, sku, brand, note, pop, src, spec, qty }] }

  Firestore shape (PLAN.md §5), one doc per product in products/{id}:
    { name, ta[], aliases[], cat, subcat?, img, sellCount, updatedAt,
      variants: [{ id, label, ta[], aliases[], shelf, box, price, unit, img?, color?,
                   minPrice?, sku?, brand?, note?, popularity?, priceSource?, spec?, openingQty? }] }
  The fields with ? are optional details from the shop's product sheet. The finder
  doesn't need them, but they are kept so the sheet can be exported again in full.

  Ids come from the English name and the size, so importing the same CSV again
  updates the same docs (and later, the same stock entries) instead of making new ones.
*/

const list = x => (x == null ? [] : Array.isArray(x) ? x : [x]);
// optional details: short name → Firestore field → CSV column
const MORE = [["mp", "minPrice", "Min price"], ["sku", "sku", "SKU"], ["brand", "brand", "Brand"], ["note", "note", "Customer answer"],
  ["pop", "popularity", "Popularity"], ["src", "priceSource", "Price source"], ["spec", "spec", "Spec"], ["qty", "openingQty", "Stock qty"],
  ["lp", "loosePrice", "Metre price"]]; // a coil sold loose: price of one metre
const uniq = a => [...new Set(a.filter(Boolean))];
const hash = s => { let h = 5381; for (const ch of s) h = (h * 33 + ch.codePointAt(0)) >>> 0; return h.toString(36); };
const slug = s => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);

export const productId = name => slug(name) || "p-" + hash(String(name));
// '½"' and '1/2"' are the same size, so the id is made from canon(): "0-5-inch"
const variantKey = label => (label ? slug(canon(label)) || "v-" + hash(label) : "std");

// Firestore rejects `undefined`; leave such fields out
function clean(o) {
  const r = {};
  for (const [k, v] of Object.entries(o)) if (v !== undefined && v !== "") r[k] = v;
  return r;
}

export function toDoc(p) {
  const names = list(p.n), name = names[0];
  const id = productId(name), used = new Set();
  const vs = p.v && p.v.length ? p.v : [{ img: p.img, ...Object.fromEntries(MORE.map(([k]) => [k, p[k]])) }];
  const variants = vs.map(v => {
    let vid = `${id}--${variantKey(v.v)}`;
    for (let k = 2; used.has(vid); k++) vid = `${id}--${variantKey(v.v)}-${k}`;
    used.add(vid);
    return clean({
      id: vid, label: v.v || "", ta: list(v.ta), aliases: list(v.a),
      shelf: v.s ?? p.s, box: v.b ?? p.b, price: v.p ?? p.p, unit: v.u ?? p.u,
      img: v.img === p.img && !(p.v && p.v.length) ? undefined : v.img, color: v.color,
      ...Object.fromEntries(MORE.map(([k, f]) => [f, v[k]]))
    });
  });
  // keep the empty label and lists so every variant has the same fields
  variants.forEach(v => { v.label ??= ""; v.ta ??= []; v.aliases ??= []; });
  return {
    id,
    doc: clean({ name, ta: list(p.ta), aliases: uniq([...names.slice(1), ...list(p.a)]), cat: p.c || "hardware", subcat: p.sub, img: p.img, variants }),
  };
}

export function fromDoc(d) {
  const vs = d.variants || [];
  const base = { id: d.id, n: d.name, ta: d.ta || [], a: d.aliases || [], c: d.cat || "hardware", img: d.img || "", sellCount: d.sellCount || 0 };
  if (d.subcat) base.sub = d.subcat;
  if (d.lastSold) base.last = d.lastSold; // { variantId: { price, at, ok } }: sold at, when the list had no price
  const more = v => { const o = {}; for (const [k, f] of MORE) if (v[f] !== undefined) o[k] = v[f]; return o; };
  if (vs.length <= 1 && !(vs[0] && vs[0].label)) {
    const v = vs[0] || {};
    return { ...base, s: v.shelf, b: v.box, p: v.price, u: v.unit, img: v.img || base.img, vid: v.id, ...more(v) };
  }
  return {
    ...base,
    v: vs.map(v => ({ id: v.id, v: v.label, ta: v.ta || [], a: v.aliases || [], s: v.shelf, b: v.box, p: v.price, u: v.unit, img: v.img, color: v.color, ...more(v) })),
  };
}

// ---- CSV export, in the same columns the import reads (sheet-template/)
const HEAD = ["Product", "Tamil name", "Other names", "Category", "Size / type", "Size Tamil", "Size other names", "Shelf", "Box", "Price", "Unit", "Picture", "Colour",
  "Subcategory", ...MORE.map(m => m[2])];
const cell = x => { const s = x == null ? "" : String(x); return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
const joinL = a => (a || []).join(", ");

export function docsToCSV(docs) {
  const rows = [HEAD];
  for (const d of docs) {
    (d.variants || [{}]).forEach((v, i) => rows.push([
      d.name, i ? "" : joinL(d.ta), i ? "" : joinL(d.aliases), d.cat, v.label, joinL(v.ta), joinL(v.aliases),
      v.shelf, v.box, v.price, v.unit, i ? (v.img && v.img !== d.img ? v.img : "") : v.img || d.img, v.color,
      i ? "" : d.subcat, ...MORE.map(([, f]) => v[f]),
    ]));
  }
  return "﻿" + rows.map(r => r.map(cell).join(",")).join("\r\n") + "\r\n";
}

// Prices typed at the counter and confirmed by the owner. If the sheet still has none, keep them.
const priceField = key => (key.endsWith("~m") ? "loosePrice" : "price");
export function confirmPrice(doc, key, price) {
  const vid = key.replace(/~m$/, "");
  return {
    variants: (doc.variants || []).map(v => (v.id === vid ? { ...v, [priceField(key)]: price } : v)),
    lastSold: { ...(doc.lastSold || {}), [key]: { ...((doc.lastSold || {})[key] || { at: 0 }), price, ok: true } },
  };
}
export function keepConfirmed(newDocs, oldDocs) {
  const old = new Map(oldDocs.map(d => [d.id, d.lastSold || {}]));
  return newDocs.map(n => ({ ...n, doc: { ...n.doc, variants: n.doc.variants.map(v => {
    const last = old.get(n.id) || {}, out = { ...v };
    for (const key of [v.id, v.id + "~m"]) if (last[key] && last[key].ok && !(v[priceField(key)] > 0)) out[priceField(key)] = last[key].price;
    return out;
  }) } }));
}
// Sheet rows with only a picture: the product stays as it is and gets the picture (a row with a
// size: only that size). Names that aren't in the app are listed, not added as empty products.
export function addPictures(products, oldDocs) {
  const old = new Map(oldDocs.map(d => [d.id, d])), docs = [], unknown = [];
  for (const p of products) {
    const id = productId(p.n), o = old.get(id);
    if (!o) { unknown.push(p.n); continue; }
    const { id: _, sellCount, updatedAt, lastSold, ...doc } = o;
    doc.variants = (doc.variants || []).map(v => ({ ...v }));
    for (const { v, img } of p.pics) {
      if (!v) { doc.img = img; if (doc.variants.length === 1) delete doc.variants[0].img; continue; }
      const size = doc.variants.find(x => x.label && canon(x.label) === canon(v));
      if (size) size.img = img; else unknown.push(`${p.n} ${v}`);
    }
    docs.push({ id, doc });
  }
  return { docs, unknown };
}
// A sheet without pictures must not take away the ones already in the app
const isPhoto = img => /^data:image\//.test(img || "");
export function keepPictures(newDocs, oldDocs) {
  const old = new Map(oldDocs.map(d => [d.id, d]));
  const keep = (n, o) => (o && isPhoto(o.img) && !/[/.]/.test(n.img || "") ? { ...n, img: o.img } : n);
  return newDocs.map(n => {
    const o = old.get(n.id); if (!o) return n;
    const sizes = new Map((o.variants || []).map(v => [v.id, v]));
    return { ...n, doc: { ...keep(n.doc, o), variants: n.doc.variants.map(v => keep(v, sizes.get(v.id))) } };
  });
}

// Prices waiting for the owner: [{ id, key, name, label, loose, price, at }], newest first
export function pricesToConfirm(docs) {
  return docs.flatMap(d => Object.entries(d.lastSold || {}).filter(([, x]) => x && !x.ok && x.price > 0).map(([key, x]) => {
    const v = (d.variants || []).find(y => y.id === key.replace(/~m$/, "")) || {};
    return { id: d.id, key, name: d.name, label: v.label || "", loose: key.endsWith("~m"), price: x.price, at: x.at };
  })).sort((a, b) => b.at - a.at);
}

// Count what an import will change, before writing anything
export function importPlan(newDocs, oldDocs) {
  const old = new Map(oldDocs.map(d => [d.id, d]));
  // Firestore hands fields back in its own order, so compare with sorted keys
  const sorted = v => Array.isArray(v) ? v.map(sorted)
    : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().map(k => [k, sorted(v[k])])) : v;
  const same = (a, b) => JSON.stringify(sorted(strip(a))) === JSON.stringify(sorted(strip(b)));
  const strip = d => { const { id, sellCount, updatedAt, lastSold, ...r } = d || {}; return r; };
  const add = [], change = [], keep = [];
  for (const n of newDocs) {
    const o = old.get(n.id);
    if (!o) add.push(n); else if (!same(n.doc, o)) change.push(n); else keep.push(n);
  }
  const ids = new Set(newDocs.map(n => n.id));
  const missing = oldDocs.filter(d => !ids.has(d.id));
  return { add, change, keep, missing };
}

export { parseCSV };
