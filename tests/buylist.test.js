// The spoken buying list and the WhatsApp message, on a stand-in for the shop's own sheet
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { freeRow, listText, sortList, toSend, waLink } from "../src/buylist.js";
import { parse } from "../src/nlu/parse.js";
import { PRODUCTS } from "../src/products.js";
import { setProducts } from "../src/search.js";
import { loadShop } from "./shop-fixture.js";

beforeAll(loadShop); afterAll(() => setProducts(PRODUCTS));
const said = (t, ctx = {}) => { const r = parse([t], { customers: [], partners: [], ...ctx }); return [r.intent, ...(r.items || []).map(x => `${x.saidQty ? x.qty : "?"} × ${x.free ? "new: " + x.q : x.it.name + (x.vi != null && x.it.multi ? " " + x.it.vars[x.vi].label : "")}${x.loose ? " loose" : ""}`)]; };

describe("what to buy, said out loud", () => {
  it.each([
    ["10 எல்போ 63 mm வாங்கணும்", ["buy", "10 × PVC Elbow 90° 63mm"]],
    ["insulation tape வாங்கணும்", ["buy", "? × Insulation Tape"]],
    ["need to buy 5 insulation tape", ["buy", "5 × Insulation Tape"]],
    ["order 20 end cap 110 mm", ["buy", "20 × PVC End Cap 110mm"]],
    ["5 kilo nails வாங்கணும்", ["buy", "5 × Wire Nails 2 inch"]],
    ["10 சுவர் பட்டி வாங்கணும்", ["buy", "10 × new: சுவர் பட்டி"]],
    ["wall putty vaanganum", ["buy", "? × new: wall putty"]],
    ["டேப் தீர்ந்துடுச்சு", ["outOfStock", "? × Insulation Tape"]],
    ["எல்போ வாங்கணும்", ["buy", "? × PVC Elbow 90°"]],
  ])("%s", (t, out) => expect(said(t)).toEqual(out));
  it.each(["வாங்கற லிஸ்ட்", "buying list", "show my list", "லிஸ்ட் காட்டு", "லிஸ்ட் அனுப்பு"])("opens the list: %s", t => expect(said(t)[0]).toBe("buyList"));
  it("needs only the item on the list's own page", () => {
    expect(said("20 insulation tape", { awaiting: "buy" })).toEqual(["buy", "20 × Insulation Tape"]);
    expect(said("tape finished", { awaiting: "buy" })).toEqual(["buy", "? × Insulation Tape"]);
    expect(said("ரெண்டு insulation tape, 5 solvent", { awaiting: "buy" })).toEqual(["buy", "2 × Insulation Tape", "5 × PVC Solvent Cement 100 ml"]);
    expect(said("insulation tape 20, wall putty 5", { awaiting: "buy" })).toEqual(["buy", "20 × Insulation Tape", "5 × new: wall putty"]);
    expect(said("insulation tape 20 wall putty 5 63 mm elbow 12", { awaiting: "buy" })).toEqual(["buy", "20 × Insulation Tape", "5 × new: wall putty", "12 × PVC Elbow 90° 63mm"]);
    expect(said("elbow 63 mm", { awaiting: "buy" })).toEqual(["buy", "? × PVC Elbow 90° 63mm"]);
    expect(said("20 insulation tape வந்துச்சு", { awaiting: "buy" })[0]).toBe("arrival");
    expect(said("தப்பு", { awaiting: "buy" })[0]).toBe("undo");
    expect(said("45", { awaiting: "buy" })[0]).toBe("none");
  });
  it("leaves selling as it was", () => { expect(said("2 insulation tape")[0]).toBe("addToBill"); expect(said("insulation tape வேணும்")[0]).toBe("find"); expect(said("பணம்", { inBill: true })[0]).toBe("closeBill"); });
  it("gives the same new thing the same line", () => expect(freeRow({ q: "wall putty", qty: 1 })).toEqual({ ...freeRow({ q: "Wall Putty", qty: 1 }), name: "Wall putty" }));
});

describe("the message for the wholesaler", () => {
  const rows = [{ name: "Insulation Tape", qty: 20, requestedAt: 1 }, { name: "PVC Elbow 90°", label: "63mm", qty: 0, requestedAt: 3 }, { name: "Wire Nails", label: "2 inch", qty: 5, unit: "kg", requestedAt: 2, sentAt: 9 }];
  it("puts what isn't sent yet first", () => expect(sortList(rows).map(r => r.name)).toEqual(["PVC Elbow 90°", "Insulation Tape", "Wire Nails"]));
  it("sends only what isn't sent yet; then all again", () => { expect(toSend(rows)).toHaveLength(2); expect(toSend(rows.map(r => ({ ...r, sentAt: 1 })))).toHaveLength(3); expect(toSend([])).toEqual([]); });
  it("is a plain numbered list", () => expect(listText(rows, "My Hardware", new Date(2026, 11, 24).getTime())).toBe("My Hardware\nOrder, 24 Dec 2026\n\n1. Insulation Tape - 20\n2. PVC Elbow 90° 63mm\n3. Wire Nails 2 inch - 5 kg"));
  it.each([["98765 43210", "https://wa.me/919876543210?"], ["+91 98765-43210", "https://wa.me/919876543210?"], ["098765 43210", "https://wa.me/919876543210?"], ["", "https://wa.me/?"], [undefined, "https://wa.me/?"], ["123", "https://wa.me/?"]])("number %s", (n, out) => expect(waLink(n, "a & b\nc")).toBe(out + "text=a%20%26%20b%0Ac"));
});
