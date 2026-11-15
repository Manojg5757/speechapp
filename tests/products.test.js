import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { PRODUCTS } from "../src/products.js";
import { search, setProducts } from "../src/search.js";
import { sheetToProducts } from "../src/sheet.js";
import { docsToCSV, fromDoc, importPlan, toDoc } from "../src/productDocs.js";

const docsOf = products => products.map(toDoc).map(({ id, doc }) => ({ id, ...doc }));
const top = q => { const r = search(q)[0]; return r && [r.it.name, r.vi, r.missing]; };

// What the finder answered before products moved to Firestore
const EXPECT = [
  ["elbow", ["PVC elbow", null, ""]],
  ["எல்போ முக்கால் இஞ்ச்", ["PVC elbow", 1, ""]],
  ["solvent 50 ml", ["Solvent cement", 0, ""]],
  ["pipe glue", ["Solvent cement", null, ""]],
  ["கருப்பு டேப்", ["Insulation tape", 0, ""]],
  ["bulb 12 watt", ["LED bulb", 1, ""]],
  ["teflon", ["Teflon tape", 0, ""]],
  ["nalli", ["Bib tap (brass)", 0, ""]],
  ["wire 1.5", ["Copper wire (90 m)", 2, ""]],
  ["gitti", ["Rawl plug / gitti (pack)", 0, ""]],
  ["screw 2 inch", ["Wood screws (pack of 50)", 2, ""]],
  ["10w bulb", ["LED bulb", null, "10 w"]],
];

afterEach(() => setProducts(PRODUCTS));

describe("finder", () => {
  it.each(EXPECT)("sample list: %s", (q, want) => { setProducts(PRODUCTS); expect(top(q)).toEqual(want); });
  it.each(EXPECT)("after a Firestore round trip: %s", (q, want) => {
    setProducts(docsOf(PRODUCTS).map(fromDoc));
    expect(top(q)).toEqual(want);
  });
  it("finds products imported from the CSV template", () => {
    setProducts(docsOf(sheetToProducts(readFileSync("sheet-template/kadai-products.csv", "utf8"))).map(fromDoc));
    for (const [q, want] of EXPECT) expect(top(q)?.[0]).toBe(want[0]);
  });
});

describe("Firestore docs", () => {
  const docs = PRODUCTS.map(toDoc);

  it("gives every product and variant a unique, stable id", () => {
    const ids = docs.map(d => d.id), vids = docs.flatMap(d => d.doc.variants.map(v => v.id));
    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(vids).size).toBe(vids.length);
    expect(PRODUCTS.map(toDoc)).toEqual(docs);
    expect(ids).toContain("pvc-elbow");
    expect(docs.find(d => d.id === "pvc-elbow").doc.variants.map(v => v.id))
      .toEqual(["pvc-elbow--0-5-inch", "pvc-elbow--0-75-inch", "pvc-elbow--1-inch"]);
  });

  it("writes the same size the same way, so re-imports keep ids", () => {
    const a = toDoc({ n: "PVC elbow", v: [{ v: '½"' }] }).doc.variants[0].id;
    const b = toDoc({ n: "PVC elbow", v: [{ v: "1/2 inch" }] }).doc.variants[0].id;
    expect(a).toBe(b);
  });

  it("has no undefined fields (Firestore rejects them)", () => {
    const bad = JSON.stringify(docs, (k, v) => (v === undefined ? "UNDEF" : v));
    expect(bad).not.toContain("UNDEF");
  });

  it("keeps a plain product (no sizes) plain", () => {
    const tap = docs.find(d => d.id === "bib-tap-brass");
    expect(tap.doc.variants).toHaveLength(1);
    expect(tap.doc.variants[0]).toMatchObject({ label: "", shelf: 3, box: 2, price: 260 });
    expect(fromDoc({ id: tap.id, ...tap.doc })).toMatchObject({ s: 3, b: 2, p: 260, vid: "bib-tap-brass--std" });
  });

  it("variant prices and boxes override the product's", () => {
    const sol = docs.find(d => d.id === "solvent-cement").doc;
    expect(sol.variants[2]).toMatchObject({ label: "250 ml", price: 240, unit: "tin", box: 10, shelf: 3 });
    expect(sol.aliases).toContain("Pipe glue");
  });
});

describe("CSV", () => {
  it("export → import gives the same products", () => {
    const docs = docsOf(PRODUCTS);
    const again = docsOf(sheetToProducts(docsToCSV(docs)));
    expect(again).toEqual(docs);
  });

  it("the template imports cleanly", () => {
    const products = sheetToProducts(readFileSync("sheet-template/kadai-products.csv", "utf8"));
    expect(products).toHaveLength(23);
    const docs = docsOf(products);
    expect(docsOf(sheetToProducts(docsToCSV(docs)))).toEqual(docs);
  });

  it("handles commas and quotes in cells", () => {
    const docs = [{ id: "x", name: 'Pipe, "big"', ta: [], aliases: ["a, b"], cat: "plumbing", variants: [{ id: "x--std", label: "", ta: [], aliases: [], price: 5 }] }];
    expect(docsOf(sheetToProducts(docsToCSV(docs)))[0]).toMatchObject({ name: 'Pipe, "big"', aliases: ["a", "b"] });
  });
});

describe("import plan", () => {
  it("counts new, changed, unchanged and missing", () => {
    const old = docsOf(PRODUCTS).map(d => ({ ...d, sellCount: 9, updatedAt: { seconds: 1 } }));
    const next = PRODUCTS.slice(1).map(p => (p.n === "Shower head" ? { ...p, p: 400 } : p));
    next.push({ n: "Gate valve", c: "plumbing", p: 300 });
    const plan = importPlan(next.map(toDoc), old);
    expect(plan.add.map(d => d.id)).toEqual(["gate-valve"]);
    expect(plan.change.map(d => d.id)).toEqual(["shower-head"]);
    expect(plan.keep).toHaveLength(PRODUCTS.length - 2);
    expect(plan.missing.map(d => d.id)).toEqual(["pvc-pipe-10-ft"]);
  });

  it("ignores field order (Firestore returns its own order)", () => {
    const shuffle = o => Array.isArray(o) ? o.map(shuffle)
      : o && typeof o === "object" ? Object.fromEntries(Object.keys(o).reverse().map(k => [k, shuffle(o[k])])) : o;
    const old = docsOf(PRODUCTS).map(shuffle);
    const plan = importPlan(PRODUCTS.map(toDoc), old);
    expect(plan.change).toHaveLength(0);
    expect(plan.keep).toHaveLength(PRODUCTS.length);
  });
});
