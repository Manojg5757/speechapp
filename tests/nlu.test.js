import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { parse, amountOf } from "../src/nlu/parse.js";
import { canon, setProducts } from "../src/search.js";
import { PRODUCTS } from "../src/products.js";
import { toDoc, fromDoc } from "../src/productDocs.js";

const { customers, cases } = JSON.parse(readFileSync("tests/utterances.json", "utf8"));
const show = x => `${x.qty} × ${x.it ? x.it.id : "?"} ${x.it && x.vi != null ? x.it.vars[x.vi].label : x.it && x.it.multi ? "?" : ""}`;

// Products as the app gets them from Firestore (with ids)
beforeAll(() => setProducts(PRODUCTS.map(toDoc).map(({ id, doc }) => fromDoc({ id, ...doc }))));
afterAll(() => setProducts(PRODUCTS));

// The golden set: every phrase she says must keep working
describe("utterances.json", () => {
  it.each(cases.map(c => [c.say + (c.ctx ? " " + JSON.stringify(c.ctx) : ""), c]))("%s", (_, c) => {
    const r = parse([c.say], { customers, ...(c.ctx || {}) });
    expect(r.intent).toBe(c.intent);
    if (c.items) expect(r.items.map(show)).toEqual(c.items);
    if (c.customer) expect(r.customer && r.customer.id).toBe(c.customer);
    if (c.name) expect(r.name).toBe(c.name);
    if (c.amount) expect(r.amount).toBe(c.amount);
    if (c.payMode) expect(r.payMode).toBe(c.payMode);
    if (c.intent !== "none") expect(r.score).toBeGreaterThanOrEqual(0.5);
  });
  it("has at least 60 cases", () => expect(cases.length).toBeGreaterThanOrEqual(60));
});

describe("numbers", () => {
  it.each([
    ["இருநூத்தி ஐம்பது", "250"], ["rendu nooru aimbathu", "250"], ["aayirathu anjooru", "1500"], ["ஆயிரத்து ஐநூறு", "1500"],
    ["twenty five", "25"], ["two hundred fifty", "250"], ["மூணு டஜன்", "36"], ["பதினாறு", "16"], ["இருபத்தி அஞ்சு", "25"],
    ["two fifty", "2 50"], ["ரெண்டாயிரத்து ஐநூறு", "2500"],
  ])("%s → %s", (t, out) => expect(canon(t)).toBe(out));
  it("keeps qty and fraction apart in a bill", () => expect(canon("ரெண்டு அரை இஞ்ச்", { keepQty: true })).toBe("2 0.5 inch"));
  it("still folds them for the finder", () => expect(canon("1 அரை inch")).toBe("1.5 inch"));
  it.each([["two fifty", 250], ["250", 250], ["ஆயிரத்து ஐநூறு ரூபாய்", 1500], ["no number", 0]])("amount: %s → %s", (t, n) => expect(amountOf(t)).toBe(n));
});

describe("alternatives", () => {
  it("picks the guess it understands best", () => {
    const r = parse(["முருகன் ஐம்பது கடல்", "முருகன் ஐம்பது கடன்"], { customers });
    expect(r.intent).toBe("credit");
    expect(r.amount).toBe(50);
  });
});
