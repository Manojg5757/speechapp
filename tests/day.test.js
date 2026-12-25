// The night close: the sums must be right, because she checks real money against them
import { describe, expect, it } from "vitest";
import { closedToday, closeId, closings, dayKey, dayStart, drawer, morningChange, settle, sumDay } from "../src/day.js";

const at = (d, h, m = 0) => new Date(2026, 11, d, h, m).getTime();
const line = (variantId, qty, amount, more = {}) => ({ variantId, productId: variantId.split("--")[0], name: variantId, label: "", qty, unitPrice: 1, amount, ...more });
const bill = (payMode, items, more = {}) => ({ items, total: items.reduce((t, x) => t + x.amount, 0), payMode, status: "closed", ...more });

describe("the shop's day", () => {
  it("runs from 4 in the morning", () => {
    expect(dayStart(at(24, 20))).toBe(at(24, 4));
    expect(dayStart(at(25, 0, 30))).toBe(at(24, 4)); // closed after midnight: still the 24th
    expect(dayStart(at(25, 4))).toBe(at(25, 4));
    expect([dayKey(at(24, 21)), dayKey(at(25, 1)), dayKey(at(25, 9))]).toEqual(["2026-12-24", "2026-12-24", "2026-12-25"]);
  });
  it("goes back over a month end", () => expect(dayKey(dayStart(new Date(2027, 0, 1, 10).getTime(), 1) + 1)).toBe("2026-12-31"));
  it("gives closes ids that sort by day", () => expect([closeId(at(25, 21)), closeId(at(9, 21)), closeId(at(24, 21))].sort().map(x => x.slice(0, 16))).toEqual(["close-2026-12-09", "close-2026-12-24", "close-2026-12-25"]));
});

describe("the day's total", () => {
  const bills = [
    bill("cash", [line("elbow--63", 4, 80), line("tape--std", 1, 20)]),
    bill("upi", [line("pipe--63", 2, 640)]),
    bill("cash", [line("tape--std", 2, 40), line("nails--2", 0.5, 55, { unit: "kg" })]),
    bill("credit", [line("elbow--63", 1, 20)]),
    bill("cash", [line("pipe--63", 9, 9999)], { status: "void" }), // taken back with Undo
  ];
  const s = sumDay(bills, [{ id: "a", kind: "payment", amount: 200 }, { id: "b", kind: "payment", amount: 50 }, { id: "c", kind: "reversal", reversedId: "b", amount: 50 }, { id: "d", kind: "credit", amount: 70 }, { id: "e", kind: "commission", amount: 30 }]);
  it("splits cash, UPI and credit, without bills taken back", () => expect(s).toMatchObject({ bills: 4, total: 855, cash: 195, upi: 640, credit: 20 }));
  it("counts old credit paid today, unless it was undone", () => expect(s.paidBack).toBe(200));
  it("joins the same size across bills, most money first", () => expect(s.items.map(x => [x.variantId, x.qty, x.amount])).toEqual([["pipe--63", 2, 640], ["elbow--63", 5, 100], ["tape--std", 3, 60], ["nails--2", 0.5, 55]]));
  it("adds halves cleanly", () => expect(sumDay([bill("cash", [line("n", 0.1, 1)]), bill("cash", [line("n", 0.2, 1)])]).items[0].qty).toBe(0.3));
  it("is all zeros on a day with no bills", () => expect(sumDay([])).toMatchObject({ bills: 0, total: 0, cash: 0, items: [] }));
});

describe("the drawer", () => {
  it("is the morning's change + cash + old credit − what was taken", () => {
    expect(drawer({ start: 500, cash: 195, paidBack: 200, out: 100 })).toBe(795);
    expect(drawer({ cash: 195 })).toBe(195);
    expect(drawer({ start: 100, out: 400 })).toBe(0);
  });
  it.each([[795, 0, 500, 295], [755, -40, 500, 255], [800, 5, 500, 300], [300, -495, 300, 0], [0, -795, 0, 0]])("counted %s: %s, leave %s, take %s", (counted, diff, left, take) =>
    expect(settle(counted, 795, 500)).toEqual({ diff, left, take }));
});

describe("closed days", () => {
  const close = (day, t, more = {}) => ({ id: `close-${day}-${t}`, kind: "dayclose", day, at: t, left: 500, total: 855, cash: 195, upi: 640, paidBack: 0, ...more });
  const rows = [close("2026-12-22", 1, { left: 300 }), close("2026-12-23", 2, { left: 400 }), close("2026-12-23", 3, { left: 450 }), close("2026-12-24", 4), { id: "x", kind: "reversal", reversedId: "close-2026-12-24-4" }];
  it("keeps the last count of each day, and drops one that was undone", () => expect(closings(rows).map(r => [r.day, r.at])).toEqual([["2026-12-23", 3], ["2026-12-22", 1]]));
  it("starts the morning with what the last close left", () => expect([morningChange(rows, "2026-12-24"), morningChange(rows, "2026-12-23"), morningChange([], "2026-12-24")]).toEqual([450, 300, null]));
  it("opens the day again when something is sold after closing", () => {
    const r = [close("2026-12-24", 4)], s = { total: 855, cash: 195, upi: 640, paidBack: 0 };
    expect(closedToday(r, "2026-12-24", s)).toMatchObject({ at: 4 });
    expect(closedToday(r, "2026-12-24", { ...s, total: 865, cash: 205 })).toBe(null);
    expect(closedToday(rows, "2026-12-24", s)).toBe(null);
  });
});
