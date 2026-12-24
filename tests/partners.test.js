// Who sent the customer, and what is due to them each month
import { describe, expect, it } from "vitest";
import { monthOf, partnerTotals } from "../src/partners.js";

const bill = (partnerId, total, more = {}) => ({ partnerId, partnerName: partnerId === "m" ? "Murugan" : "Selvam", total, status: "closed", ...more });
const bills = [bill("m", 1000), bill("s", 5000), bill("m", 455), bill("m", 9000, { status: "void" }), { total: 700, status: "closed" }];

describe("partners in a month", () => {
  it("adds up each person's bills, without bills taken back", () => expect(partnerTotals(bills).map(p => [p.name, p.bills, p.sales, p.due])).toEqual([["Selvam", 1, 5000, 0], ["Murugan", 2, 1455, 0]]));
  it("works out the commission in whole rupees", () => expect(partnerTotals(bills, [], 2.5).map(p => p.due)).toEqual([125, 36]));
  it("takes off what was paid, and puts it back when that is undone", () => {
    const paid = [{ kind: "commission", customerId: "m", name: "Murugan", amount: 30 }];
    expect(partnerTotals(bills, paid, 2.5)[1]).toMatchObject({ paid: 30, due: 6 });
    expect(partnerTotals(bills, [...paid, { kind: "commission", customerId: "m", amount: -30 }], 2.5)[1]).toMatchObject({ paid: 0, due: 36 });
  });
  it("still shows someone who was paid when their bill was taken back", () => expect(partnerTotals([], [{ kind: "commission", customerId: "m", name: "Murugan", amount: 30 }], 2)[0]).toMatchObject({ name: "Murugan", sales: 0, paid: 30, due: 0 }));
  it("knows where a month starts and ends", () => {
    const m = monthOf(new Date(2027, 0, 5).getTime(), 1);
    expect([m.key, m.from, m.to]).toEqual(["2026-12", new Date(2026, 11, 1).getTime(), new Date(2027, 0, 1).getTime()]);
  });
});
