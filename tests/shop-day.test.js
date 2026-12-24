// The faults found on the shop's own list, and what one person at the counter needs. Prices are made up.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PRODUCTS } from "../src/products.js";
import { ITEMS, search, setProducts, sizeIn, canon } from "../src/search.js";
import { parse } from "../src/nlu/parse.js";
import { addLines, lineOf, setPrice, setQty, stepFor, totalOf, unpriced } from "../src/bill.js";
import { goesWith, noteOf } from "../src/advice.js";
import { groupAsked, weekOf } from "../src/asked.js";
import { coilLength, convert, soldBy } from "../src/measure.js";
import { confirmPrice, docsToCSV, importPlan, keepConfirmed, pricesToConfirm, toDoc } from "../src/productDocs.js";
import { sheetToProducts } from "../src/sheet.js";
import { speechText } from "../src/speak.js";
import { loadShop } from "./shop-fixture.js";

beforeAll(loadShop); afterAll(() => setProducts(PRODUCTS));
const item = n => ITEMS.find(x => x.name.startsWith(n));
const top = q => { const r = search(q)[0]; return r && r.safe ? `${r.it.name} ${r.vi != null ? r.it.vars[r.vi].label : "?"}`.trim() : "nothing"; };

describe("inch and mm are the same size", () => {
  it.each([["2 inch elbow", "PVC Elbow 90° 63mm"], ["2 இன்ச் எல்போ", "PVC Elbow 90° 63mm"], ["எல்போ ரெண்டு இஞ்ச்", "PVC Elbow 90° 63mm"], ["63 mm elbow", "PVC Elbow 90° 63mm"],
    ["2 inch tee", "PVC Tee 63mm"], ["3 inch coupler", "PVC Coupler / Socket 90mm"], ["4 inch end cap", "PVC End Cap 110mm"], ["2.5 inch bend", "PVC Long Bend 90° 75mm"],
    ["2 inch thread adapter", "PVC MTA (Male Thread Adapter) 63mm"], ["2.5 inch to 2 inch reducer", "PVC Reducer 75x63mm"], ["75 x 63 reducer", "PVC Reducer 75x63mm"], ["3 by 2.5 inch reducer", "PVC Reducer 90x75mm"],
    ["2 inch reducer", "PVC Reducer 75x63mm"]])("%s → %s", (q, out) => expect(top(q)).toBe(out));
  it("asks which one when a size fits two reducers", () => { const r = search("3 inch reducer")[0]; expect([r.it.name, r.vi, r.missing]).toEqual(["PVC Reducer", null, ""]); });
  it("still says so when the size really isn't there", () => expect(search("5 inch elbow")[0]).toMatchObject({ vi: null, missing: "5 inch" }));
  it("doesn't touch nails", () => expect(item("Wire Nails").vars[0].eq).toBe(""));
  it("answers in the measure she asked in", () => { expect(speechText(search("2 inch elbow")[0], null, "en")).toMatch(/2 inch/i); expect(speechText(search("63mm elbow")[0], null, "en")).toMatch(/63/); });
});

describe("foot valve is not a length", () => {
  it.each([["foot valve", "Foot Valve ?"], ["foot valve 2 inch", "Foot Valve 2 inch"], ["அடி வால்வு", "Foot Valve ?"], ["அடி வால்வு 3 இன்ச்", "Foot Valve 3 inch"]])("%s → %s", (q, out) => expect(top(q)).toBe(out));
  it("one foot valve is one", () => expect(parse(["one foot valve"]).items[0]).toMatchObject({ qty: 1, it: { name: "Foot Valve" } }));
  it("10 foot is still a length", () => expect(canon("10 foot pipe")).toBe("10 ft pipe"));
});

describe("not in the shop", () => {
  it.each(["wall putty", "பெயிண்ட்", "paint", "hinge", "வால் புட்டி"])("%s shows no other card", q => {
    expect(top(q)).toBe("nothing");
    const r = parse([q]); expect(r.items.some(x => x.it && x.safe)).toBe(false);
  });
  it.each([["insulasion tape", "Insulation Tape"], ["elbows", "PVC Elbow 90° ?"], ["வால்வு", "PVC Ball Valve ?"]])("a slip of the tongue is still found: %s", (q, out) => expect(top(q)).toBe(out));
  it("a week's list: repeats are counted, most asked first", () => {
    const at = Date.now(), rows = [{ kind: "asked", words: "hinge", at }, { kind: "asked", words: "Hinge", at: at - 5, want: ["good"] }, { kind: "asked", words: "paint", at }, { kind: "asked", words: "PVC Elbow", size: "5 inch", at }, { text: "blah", at }];
    expect(groupAsked(rows).map(x => [x.words, x.size, x.n])).toEqual([["hinge", "", 2], ["paint", "", 1], ["PVC Elbow", "5 inch", 1]]);
    expect(groupAsked(rows)[0].want).toEqual(["good"]);
    expect(weekOf(1e12, 1).to).toBe(weekOf(1e12, 0).from);
  });
});

describe("stock, said out loud", () => {
  it.each([["tape is finished", "outOfStock"], ["டேப் தீர்ந்துடுச்சு", "outOfStock"], ["டேப் முடிஞ்சுடுச்சு", "outOfStock"], ["டேப் காலி", "outOfStock"], ["tape theernthuduchu", "outOfStock"],
    ["20 pipes came", "arrival"], ["20 பைப் வந்துச்சு", "arrival"], ["20 pipe vanthuchu", "arrival"], ["10 tape received", "arrival"]])("%s → %s", (q, intent) => expect(parse([q]).intent).toBe(intent));
  it("how many, and of what", () => expect(parse(["20 pipes came"]).items[0]).toMatchObject({ qty: 20, saidQty: true, vi: null, it: { name: "PVC Agri Pipe" } }));
  it("the size as well", () => expect(parse(["12 two inch elbow came"]).items[0].it.name).toBe("PVC Elbow 90°"));
  it("a thing we don't have doesn't become stock", () => expect(parse(["paint is finished"]).intent).toBe("none"));
});

describe("no ₹0 line", () => {
  const tap = () => item("Bib Tap");
  it("an item with no price is held until it has one", () => {
    let b = addLines([], [lineOf(tap(), 0, 2)]);
    expect(unpriced(b)).toMatchObject({ noPrice: true, unitPrice: 0 });
    b = setPrice(b, b[0].variantId, 45);
    expect([unpriced(b), totalOf(b)]).toEqual([null, 90]);
  });
  it("the next time it uses what it was last sold for", () => expect(lineOf({ ...tap(), vars: [{ ...tap().vars[0], last: { price: 45, at: 1 } }] }, 0)).toMatchObject({ unitPrice: 45, noPrice: true }));
  it("spoken number answers the question, or cancels it", () => {
    expect(parse(["நாப்பத்தி அஞ்சு"], { awaiting: "price" })).toMatchObject({ intent: "price", price: 45 });
    expect(parse(["தப்பு"], { awaiting: "price" }).intent).toBe("undo");
  });
  it("the owner confirms it; an import without a price keeps it", () => {
    const { id, doc } = toDoc({ n: "Bib Tap", c: "plumbing" }), key = doc.variants[0].id, old = { id, ...doc, lastSold: { [key]: { price: 45, at: 5, ok: false } } };
    expect(pricesToConfirm([old])).toMatchObject([{ key, price: 45, name: "Bib Tap" }]);
    const ok = { ...old, ...confirmPrice(old, key, 50) };
    expect(ok.variants[0].price).toBe(50); expect(pricesToConfirm([ok])).toEqual([]);
    const again = keepConfirmed([{ id, doc }], [ok]);
    expect(again[0].doc.variants[0].price).toBe(50); expect(importPlan(again, [ok]).keep.length).toBe(1);
  });
});

describe("sold by metre, foot and kilo", () => {
  it.each([["kg", "kg"], ["per metre", "m"], ["metre", "m"], ["feet", "ft"], ["coil", "coil"], ["length (6 m)", ""], ["piece", ""], ["", ""]])("unit “%s” → “%s”", (u, k) => expect(soldBy(u)).toBe(k));
  it("reads the coil length", () => { expect(coilLength("House Wire 1.5 sq mm (90 m)")).toBe(90); expect(convert(10, "ft", "m")).toBe(3.05); });
  const bill = q => { const x = parse([q]).items[0]; return lineOf(x.it, x.vi, x.qty, { loose: x.loose }); };
  it.each([["அரை கிலோ ஆணி", 0.5, 55], ["கால் கிலோ ஆணி", 0.25, 28], ["ரெண்டு அரை கிலோ ஆணி", 2.5, 275], ["2 kg nails", 2, 220], ["500 gram nails", 0.5, 55], ["5 metre hose", 5, 150]])("%s", (q, qty, amount) => expect(bill(q)).toMatchObject({ qty, amount }));
  it("a coil: whole at the coil price, or loose metres at the metre price", () => {
    expect(bill("1.5 sq mm wire 10 metre")).toMatchObject({ qty: 10, unit: "m", unitPrice: 25, amount: 250 });
    expect(bill("1.5 sq mm wire 10 metre").stockPer * 90).toBeCloseTo(1);
    expect(bill("1.5 sq mm wire 90 metre")).toMatchObject({ qty: 1, amount: 1800 });
    expect(bill("one coil wire 1.5 sq mm")).toMatchObject({ qty: 1, amount: 1800 });
  });
  it("no metre price yet: it must be asked, not the coil price", () => expect(bill("2.5 sq mm wire 10 metre")).toMatchObject({ unitPrice: 0, noPrice: true }));
  it("coil and loose are two lines; + adds a quarter kilo", () => {
    const w = item("House Wire"); expect(addLines([lineOf(w, 0, 1)], [lineOf(w, 0, 5, { loose: true })]).length).toBe(2);
    const n = lineOf(item("Wire Nails"), 0, 0.5); expect(setQty([n], n.variantId, n.qty + stepFor(n))[0]).toMatchObject({ qty: 0.75, amount: 83 });
  });
  it("a size is not an amount", () => expect(parse(["2 inch 6 kg pipe"]).items[0]).toMatchObject({ qty: 1, it: { name: "PVC Agri Pipe" } }));
  it("metre price survives export and import", () => {
    const [p] = sheetToProducts("name,local_names,category,unit,price_min,metre_price\nHouse Wire 1 sq mm (90 m),வயர்,Electrical,coil,900,12\n"), d = toDoc(p);
    expect(d.doc.variants[0].loosePrice).toBe(12);
    expect(importPlan(sheetToProducts(docsToCSV([{ id: d.id, ...d.doc }])).map(toDoc), [{ id: d.id, ...d.doc }]).keep.length).toBe(1);
  });
});

describe("advice", () => {
  const names = (n, vi) => goesWith(item(n), vi, ITEMS).map(g => `${g.it.name} ${g.it.vars[g.vi].label}`.trim());
  it("at most two, in the same size", () => { const v = search("2 inch elbow")[0]; expect(names("PVC Elbow", v.vi)).toEqual(["PVC Solvent Cement 100 ml", expect.stringMatching(/PVC Agri Pipe 2 inch/)]); });
  it("never more than two, never itself, only what's in the list", () => ITEMS.forEach(it => { const g = goesWith(it, it.multi ? 0 : null, ITEMS); expect(g.length).toBeLessThanOrEqual(2); g.forEach(x => expect(x.it).not.toBe(it)); }));
  it("not what is already on the bill", () => expect(goesWith(item("PVC Elbow"), 0, ITEMS, new Set([item("PVC Solvent").vars[0].id])).some(g => g.it.name.includes("Solvent"))).toBe(false));
  it("carries the stored customer answer", () => expect(noteOf(item("Foot Valve"), 0)).toBe("Advice about Foot Valve."));
});
it("'which size?' can be answered by voice", () => { expect(sizeIn("2 inch", item("PVC Elbow"))).toBe(0); expect(sizeIn("2 inch tee", item("PVC Elbow"))).toBe(null); });
