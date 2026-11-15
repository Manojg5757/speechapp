import { describe, expect, it } from "vitest";
import { PRODUCTS } from "../src/products.js";
import { toDoc, fromDoc } from "../src/productDocs.js";
import { search, setProducts } from "../src/search.js";
import { addLines, lineOf, setQty, totalOf } from "../src/bill.js";

setProducts(PRODUCTS.map(toDoc).map(({ id, doc }) => fromDoc({ id, ...doc })));
const find = q => search(q)[0];

describe("bill maths", () => {
  const elbow = find("elbow ½ inch"), tape = find("teflon tape");
  it("prices a line", () => {
    expect(lineOf(elbow.it, elbow.vi, 2)).toMatchObject({ variantId: "pvc-elbow--0-5-inch", productId: "pvc-elbow", qty: 2, unitPrice: 12, amount: 24, label: '½"' });
  });
  it("adds the same size to its qty", () => {
    let items = addLines([], [lineOf(elbow.it, elbow.vi, 2)]);
    items = addLines(items, [lineOf(elbow.it, elbow.vi, 3), lineOf(tape.it, tape.vi, 1)]);
    expect(items.map(x => [x.variantId, x.qty, x.amount])).toEqual([["pvc-elbow--0-5-inch", 5, 60], ["teflon-tape--std", 1, 15]]);
    expect(totalOf(items)).toBe(75);
  });
  it("changes and removes lines", () => {
    let items = addLines([], [lineOf(elbow.it, elbow.vi, 2), lineOf(tape.it, tape.vi, 1)]);
    items = setQty(items, "pvc-elbow--0-5-inch", 4);
    expect(totalOf(items)).toBe(63);
    items = setQty(items, "teflon-tape--std", 0);
    expect(items).toHaveLength(1);
    expect(totalOf(items)).toBe(48);
  });
  it("does not change the lines it was given", () => {
    const a = [lineOf(elbow.it, elbow.vi, 1)];
    addLines(a, [lineOf(elbow.it, elbow.vi, 1)]);
    expect(a[0].qty).toBe(1);
  });
});
