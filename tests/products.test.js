import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { PRODUCTS } from "../src/products.js";
import { search, setProducts } from "../src/search.js";
import { sheetToProducts } from "../src/sheet.js";
import { parse } from "../src/nlu/parse.js";
import { addPictures, docsToCSV, fromDoc, importPlan, keepPictures, toDoc } from "../src/productDocs.js";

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

describe("pictures from a sheet", () => {
  const PIC = "data:image/webp;base64,AAAA", PIC2 = "data:image/webp;base64,BBBB";
  const shop = () => docsOf([
    { n: "MCB", ta: "எம்சிபி", c: "electrical", img: "mcb", u: "piece", v: [{ v: "16A Single Pole", p: 260 }, { v: "32A Double Pole (DP)", p: 800 }] },
    { n: "Ceiling Rose", c: "electrical", img: "rose", p: 50, u: "piece" }]).map(d => ({ ...d, sellCount: 4, lastSold: { x: 1 } }));
  const read = rows => sheetToProducts(["Product,Size / type,Price,Picture", ...rows].join("\n"));
  it("a row with only a picture changes only the picture", () => {
    const old = shop(), { docs, unknown } = addPictures(read([`MCB,,,"${PIC}"`, `MCB,32A Double Pole (DP),,"${PIC2}"`, `Ceiling Rose,,,"${PIC}"`]), old);
    expect(unknown).toEqual([]);
    const mcb = docs[0].doc;
    expect(mcb.img).toBe(PIC); expect(mcb.variants.map(v => v.img)).toEqual([undefined, PIC2]);
    expect({ ...mcb, img: "mcb", variants: mcb.variants.map(({ img, ...v }) => v) }).toEqual((({ id, sellCount, lastSold, ...d }) => d)(old[0]));
    expect(fromDoc({ id: "ceiling-rose", ...docs[1].doc })).toMatchObject({ img: PIC, p: 50 });
    expect(old[0].img).toBe("mcb"); // what is on the screen is not touched before "Import"
    expect(importPlan(docs, docs.map(d => ({ id: d.id, ...d.doc }))).keep).toHaveLength(2); // a second import: nothing to do
  });
  it("lists names and sizes that aren't in the app instead of adding empty products", () => {
    const r = addPictures(read([`Old Name,,,"${PIC}"`, `MCB,99A,,"${PIC}"`]), shop());
    expect(r.unknown).toEqual(["Old Name", "MCB 99A"]); expect(r.docs.map(d => d.id)).toEqual(["mcb"]);
  });
  it("a row with a price is an ordinary row", () => expect(read([`Hook,,10,"${PIC}"`])[0]).toMatchObject({ n: "Hook", p: 10, img: PIC }));
  it("a later sheet without pictures keeps them, one with a new picture replaces them", () => {
    const old = docsOf([{ n: "Ceiling Rose", c: "electrical", img: PIC, p: 50 }]), again = img => keepPictures([toDoc({ n: "Ceiling Rose", c: "electrical", img, p: 60 })], old)[0].doc;
    expect(again("rose")).toMatchObject({ img: PIC }); expect(again(undefined).img).toBe(PIC);
    expect(again(PIC2).img).toBe(PIC2); expect(again("products/x.jpg").img).toBe("products/x.jpg");
    expect(again("rose").variants[0].price).toBe(60);
  });
});

describe("2 pin or 3 pin", () => {
  beforeEach(() => setProducts([{ n: "3-Pin Plug Top", a: ["plug", "பிளக்"], p: 50 }, { n: "2-Pin Plug Top", ta: "டூ பின் பிளக்", a: ["two pin plug"], p: 20 },
    { n: "Socket 6A 3-Pin", a: ["socket"], p: 110 }, { n: "2-Pin Socket", p: 40 }].map(p => ({ id: p.n, ...p }))));
  it.each([["2 pin plug", "2-Pin Plug Top"], ["3 pin plug", "3-Pin Plug Top"], ["மூணு பின் பிளக்", "3-Pin Plug Top"], ["3 pin socket", "Socket 6A 3-Pin"], ["two pin socket", "2-Pin Socket"], ["plug", "3-Pin Plug Top"]])("%s", (q, n) => {
    expect(search(q)[0]).toMatchObject({ safe: true, it: { name: n } });
    expect(parse([q]).items[0]).toMatchObject({ qty: 1, it: { name: n } }); // the number is not how many
  });
  it("how many still works", () => expect(parse(["ரெண்டு 3 pin plug"]).items[0]).toMatchObject({ qty: 2, it: { name: "3-Pin Plug Top" } }));
});
