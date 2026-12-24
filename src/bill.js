/*
  The bill being made at the counter. Pure functions (tested in tests/bill.test.js);
  money is whole rupees. The open bill is kept on the phone (localStorage) so a reload
  or a dropped call never loses it. { items, partner }: partner is who sent the customer.
*/
import { r2, stepOf } from "./measure.js";

const rupees = n => Math.round(Number(n) || 0);

const amountOf = (price, qty) => (price > 0 ? Math.max(1, rupees(price * qty)) : 0);

/*
  One line of the bill from a search result item ({ it, vi } from search.js).
    loose  metres cut from a coil: its own line and price ("…~m")
    last   (key) → a price typed in at the counter on this phone, not in the list yet
  A price missing from the list falls back to "last sold at" (sold: true); with neither,
  unitPrice is 0 and the counter must ask before the bill can close.
*/
export function lineOf(it, vi, qty = 1, { loose = false, last = () => 0 } = {}) {
  const v = it.vars[vi ?? 0], base = v.id || `${it.id || it.name}--${v.label || "std"}`, id = loose ? base + "~m" : base;
  const listed = loose ? v.lp : v.p, before = listed > 0 ? 0 : last(id) || ((loose ? v.lastLoose : v.last) || {}).price || 0;
  const unitPrice = rupees(listed > 0 ? listed : before), line = {
    variantId: id, productId: it.id || "",
    name: it.name, ta: it.ta || "", label: v.label || "", vta: v.ta || "",
    qty, unitPrice, amount: amountOf(unitPrice, qty), img: v.img || it.img || "", color: v.color || "", noPrice: !(listed > 0),
  };
  const unit = loose ? "m" : v.by && v.by !== "coil" ? v.by : "";
  if (unit) line.unit = unit;
  if (loose) { line.stockId = v.len ? base : id; line.stockPer = v.len ? 1 / v.len : 1; } // 10 m of a 90 m coil = 0.11 coil
  return line;
}
export const unpriced = items => items.find(x => !(x.unitPrice > 0)) || null;
export const setPrice = (items, id, price) => items.map(x => (x.variantId === id ? { ...x, unitPrice: rupees(price), amount: amountOf(rupees(price), x.qty) } : x));
export const stepFor = x => stepOf(x.unit);

// Add lines; the same size again adds to its qty
export function addLines(items, lines) {
  const out = items.map(x => ({ ...x }));
  for (const l of lines) {
    const same = out.find(x => x.variantId === l.variantId);
    if (same) { same.qty = r2(same.qty + l.qty); same.amount = amountOf(same.unitPrice, same.qty); }
    else out.push({ ...l });
  }
  return out;
}

export function setQty(items, variantId, qty) {
  return items.flatMap(x => (x.variantId !== variantId ? [x] : r2(qty) > 0 ? [{ ...x, qty: r2(qty), amount: amountOf(x.unitPrice, r2(qty)) }] : []));
}

export const totalOf = items => items.reduce((t, x) => t + rupees(x.amount), 0);

// ---- kept on the phone
const KEY = "openBill";
export function loadBill() {
  try { const b = JSON.parse(localStorage.getItem(KEY)); return b && Array.isArray(b.items) ? b : { items: [] }; } catch (e) { return { items: [] }; }
}
export function saveBill(b) {
  try { b.items.length ? localStorage.setItem(KEY, JSON.stringify(b)) : localStorage.removeItem(KEY); } catch (e) {}
}
