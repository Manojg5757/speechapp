import { canon } from "./search.js";
/*
  Read the product CSV (format: sheet-template/). The admin page uses this to
  import a sheet into Firestore. The old "Publish to web" link is no longer used:
  prices must not be public.
*/

// One row per size/type. Rows with the same Product make one product.
// Columns are found by their heading, so their order doesn't matter.
const COLS = {
  product: ["product"], ta: ["tamil name"], names: ["other names"], cat: ["category"],
  v: ["size / type", "size", "type", "variant"], vta: ["size tamil"], va: ["size other names"],
  s: ["shelf"], b: ["box"], p: ["price"], u: ["unit"], img: ["picture", "image", "photo"], color: ["colour", "color"],
  // extra details, kept with each size so nothing in the sheet is lost (optional)
  mp: ["min price", "minimum price"], sku: ["sku", "code"], brand: ["brand"], note: ["note", "customer answer"],
  pop: ["popularity"], src: ["price source"], spec: ["spec", "details"], qty: ["stock qty", "opening stock"],
  sub: ["subcategory", "sub category"], lp: ["metre price", "price per metre", "loose price"],
};
const EXTRA = ["mp", "sku", "brand", "note", "pop", "src", "spec", "qty", "lp"];
const CAT = {
  plumbing: "plumbing", பிளம்பிங்: "plumbing", electrical: "electrical", எலக்ட்ரிக்கல்: "electrical",
  hardware: "hardware", ஹார்டுவேர்: "hardware", tools: "hardware",
};
// "Plumbing - Agriculture" → plumbing; an unknown word stays as its own category
const catOf = c => { c = c.toLowerCase().trim(); return CAT[c] || CAT[c.split(/\s+[-–]\s+/)[0]] || c; };

export function parseCSV(text) {
  const rows = []; let row = [], f = "", q = false;
  text = text.replace(/^﻿/, "");
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"' && text[i + 1] === '"') { f += '"'; i++; }
      else if (ch === '"') q = false;
      else f += ch;
    } else if (ch === '"') q = true;
    else if (ch === ",") { row.push(f); f = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(f); rows.push(row); row = []; f = "";
    } else f += ch;
  }
  if (f || row.length) { row.push(f); rows.push(row); }
  return rows;
}

const split = s => (s || "").split(/[,،]/).map(x => x.trim()).filter(Boolean);
const num = s => { const n = parseFloat(String(s || "").replace(/[₹,\s]/g, "")); return Number.isFinite(n) ? n : undefined; };

// CSV text → the same shape as PRODUCTS in products.js
export function sheetToProducts(text) {
  const [head, ...rows] = parseCSV(text);
  if (!head) return [];
  const h = head.map(x => x.trim().toLowerCase());
  const at = {};
  for (const [k, names] of Object.entries(COLS)) at[k] = h.findIndex(x => names.includes(x));
  if (at.product < 0) {
    if (h.includes("name") && (h.includes("local_names") || h.includes("price_max"))) return shopListToProducts(h, rows);
    throw new Error("Sheet needs a 'Product' column");
  }
  const get = (r, k) => (at[k] >= 0 ? (r[at[k]] || "").trim() : "");

  const byName = new Map();
  for (const r of rows) {
    const name = get(r, "product");
    if (!name) continue;
    let p = byName.get(name.toLowerCase());
    if (!p) {
      p = { n: name, ta: [], a: [], c: "", v: [] };
      byName.set(name.toLowerCase(), p);
    }
    p.ta.push(...split(get(r, "ta")));
    p.a.push(...split(get(r, "names")));
    const c = get(r, "cat");
    if (c && !p.c) p.c = catOf(c);
    if (!p.sub && get(r, "sub")) p.sub = get(r, "sub");
    const img = get(r, "img");
    const v = {
      v: get(r, "v"), ta: split(get(r, "vta")), a: split(get(r, "va")),
      s: num(get(r, "s")), b: num(get(r, "b")), p: num(get(r, "p")), u: get(r, "u") || undefined,
      img: img || undefined, color: get(r, "color") || undefined,
    };
    for (const k of EXTRA) { const x = k === "mp" || k === "qty" || k === "lp" ? num(get(r, k)) : get(r, k); if (x !== "" && x !== undefined) v[k] = x; }
    if (!p.img && img) p.img = img;
    // a row with only a picture gives it to a product that is already there (src/productDocs.js addPictures)
    if (img && Object.keys(COLS).every(k => ["product", "v", "img"].includes(k) || !get(r, k))) (p.pics ||= []).push({ v: v.v, img });
    p.v.push(v);
  }
  // a product with one row and no size is a plain product
  return [...byName.values()].map(p => {
    if (p.pics && p.pics.length === p.v.length) return { n: p.n, pics: p.pics };
    delete p.pics;
    if (!p.c) p.c = "hardware";
    if (p.v.length === 1 && !p.v[0].v) {
      const [v] = p.v; delete p.v;
      const one = { ...p, s: v.s, b: v.b, p: v.p, u: v.u, img: v.img || p.img };
      for (const k of EXTRA) if (v[k] !== undefined) one[k] = v[k];
      return one;
    }
    // the product's own picture is on its first row; other rows only set one when it differs
    p.v.forEach(v => { if (v.img === p.img) delete v.img; });
    return p;
  });
}

/*
  The shop's own product list (Drive sheet "Hardware shop product list"): one row per
  item, with the size inside the name. Columns: id, name, local_names, category,
  subcategory, brand, variant, unit, price_min, price_max, shelf, stock_qty,
  customer_answer, aliases, popularity, price_source.

  Rows that differ only by size become one product with sizes, so "pipe 1 inch"
  picks the size: rows with the same category, subcategory and local names share a
  product when their names share a start ("PVC Elbow 90° 63mm", "… 75mm" → "PVC Elbow 90°"
  with sizes 63mm, 75mm). A "product" column, if added, decides this instead.
  Every column is kept: price_max is the price, price_min the lowest price (minPrice),
  the rest go with each size (sku, brand, note, popularity, price source, spec).
*/
const TAMIL = /[\u0B80-\u0BFF]/;
// a number and a unit, after canon(): "1.5 inch", "50 mm", "16 a", "2.5 sqmm"
// A built-in drawing (src/icons.js) for items with no picture, so no card is left blank
const DRAW = [
  [/insulation tape|teflon/i, "tape"], [/bulb/i, "bulb"], [/batten|tube ?light/i, "tubelight"], [/ceiling rose/i, "rose"],
  [/rawl plug|wall plug/i, "plug"], [/coupler|end cap|thread adapter|reducer/i, "pipe"], [/sprinkler/i, "shower"], [/hose|drip|lateral/i, "hose"], [/foot valve|ball valve|non return|valve/i, "valve"],
  [/elbow|bend/i, "elbow"], [/\btee\b/i, "tee"], [/solvent|cement/i, "tube"], [/wire|cable/i, "coil"], [/mcb|rccb|changeover|main switch/i, "mcb"],
  [/distribution board|switch board|metal box|junction box/i, "board"], [/socket/i, "socket"], [/switch|regulator|plate/i, "switch"], [/pipe/i, "pipe"],
];
const drawingFor = (...texts) => { for (const t of texts) for (const [re, d] of DRAW) if (re.test(t)) return d; return undefined; };
const SIZE = /\d+(?:\.\d+)? (?:inch|mm|sqmm|ml|l|w|a|kg|m|ft)\b/g;
function commonStart(names) {
  let p = names[0];
  for (const n of names) while (!n.startsWith(p)) p = p.slice(0, -1);
  // whole words only: "uPVC Column Pipe 1." → "uPVC Column Pipe"
  if (!names.every(n => n.length === p.length || /\s/.test(n[p.length]) || /\s$/.test(p))) p = p.replace(/\S*$/, "");
  return p.trim().replace(/[\s(/,-]+$/, "");
}

function shopListToProducts(h, rows) {
  const col = name => h.indexOf(name);
  const at = Object.fromEntries(["id", "name", "local_names", "category", "subcategory", "brand", "variant", "unit", "price_min", "price_max",
    "shelf", "stock_qty", "customer_answer", "aliases", "popularity", "price_source", "product", "picture", "metre_price"].map(k => [k, col(k)]));
  const get = (r, k) => (at[k] >= 0 ? (r[at[k]] || "").trim() : "");
  const items = rows.filter(r => get(r, "name")).map(r => ({ r, name: get(r, "name") }));

  // group the rows
  const groups = new Map();
  for (const x of items) {
    const key = get(x.r, "product").toLowerCase() || [get(x.r, "category"), get(x.r, "subcategory"), get(x.r, "local_names")].join("|").toLowerCase();
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(x);
  }
  const products = [];
  for (const g of groups.values()) {
    const own = get(g[0].r, "product");
    const start = own || (g.length > 1 ? commonStart(g.map(x => x.name)) : "");
    if (start.length >= 3) { products.push({ name: start, rows: g }); continue; }
    // nothing in common: rows whose names start with the same two words still go together
    // ("Concealed Metal Box 2M", "… 3M"), the rest are one product each
    const by2 = new Map();
    for (const x of g) { const k = x.name.toLowerCase().split(/\s+/).slice(0, 2).join(" "); by2.set(k, [...(by2.get(k) || []), x]); }
    for (const sub of by2.values()) {
      const st = sub.length > 1 ? commonStart(sub.map(x => x.name)) : "";
      if (st.length >= 3) products.push({ name: st, rows: sub });
      else sub.forEach(x => products.push({ name: x.name, rows: [x] }));
    }
  }
  // a lone row like "PVC Tee 110mm" joins "PVC Tee" when its name starts with it
  for (const one of products.filter(p => p.rows.length === 1 && p.name === p.rows[0].name)) {
    const home = products.find(p => p !== one && p.rows.length > 1 && one.name.startsWith(p.name + " ")
      && get(p.rows[0].r, "category") === get(one.rows[0].r, "category"));
    if (home) { home.rows.push(...one.rows); one.rows = []; }
  }

  return products.filter(p => p.rows.length).map(({ name, rows: g }) => {
    const r0 = g[0].r, ta = [], a = [];
    for (const x of g) {
      for (const n of split(get(x.r, "local_names"))) {
        if (!TAMIL.test(n)) { a.push(n); continue; }
        // "பைப் (pipe)": the Tamil voice says பைப், the bracket is another name
        const plain = n.replace(/\(.*?\)/g, " ").replace(/\s+/g, " ").trim(), inBr = [...n.matchAll(/\((.*?)\)/g)].map(m => m[1].trim());
        (TAMIL.test(plain) ? ta : a).push(plain || n); a.push(...inBr.filter(b => b && b !== "sometimes"));
      }
      a.push(...split(get(x.r, "aliases")));
    }
    const labels = g.map(({ name: n }) => (g.length > 1 ? n.slice(name.length).trim().replace(/^[-–,]\s*/, "") : ""));
    const sizesOf = l => [...canon(l).matchAll(SIZE)].map(m => m[0]);
    const count = new Map();
    labels.forEach(l => new Set(sizesOf(l)).forEach(z => count.set(z, (count.get(z) || 0) + 1)));
    const v = g.map(({ r }, i) => {
      const label = labels[i], spec = get(r, "variant");
      // other ways to say the size: the label without brackets, and each size in it that not
      // every row shares ("1.5 inch 6 kg", "1.5 inch", "50 mm"), so "pipe 1.5 inch" picks a size
      const plain = label.replace(/\(.*?\)/g, " ").replace(/\s+/g, " ").trim();
      const say = [...(plain && plain !== label ? [plain] : []), ...sizesOf(label).filter(z => count.get(z) < g.length && !z.endsWith(" kg"))];
      const x = {
        v: label, ta: [], a: [...new Set(say)].filter(z => canon(z) !== canon(label)),
        s: num(get(r, "shelf")), p: num(get(r, "price_max")) ?? num(get(r, "price_min")), u: get(r, "unit") || undefined,
        mp: num(get(r, "price_min")), sku: get(r, "id"), brand: get(r, "brand"), note: get(r, "customer_answer"),
        pop: get(r, "popularity"), src: get(r, "price_source"), spec, qty: num(get(r, "stock_qty")), lp: num(get(r, "metre_price")),
      };
      for (const k of Object.keys(x)) if (x[k] === "" || x[k] === undefined) delete x[k];
      if (!x.ta) x.ta = []; if (!x.a) x.a = []; if (x.v === undefined) x.v = "";
      return x;
    });
    const p = { n: name, ta: [...new Set(ta)], a: [...new Set(a)], c: catOf(get(r0, "category") || "hardware"),
      img: get(r0, "picture") || drawingFor(name, get(r0, "subcategory")) };
    if (!p.img) delete p.img;
    if (get(r0, "subcategory")) p.sub = get(r0, "subcategory");
    if (v.length === 1 && !v[0].v) { const { v: _, ta: __, a: extra, ...x } = v[0]; return { ...x, ...p, a: [...new Set([...p.a, ...extra])] }; }
    return { ...p, v };
  });
}
