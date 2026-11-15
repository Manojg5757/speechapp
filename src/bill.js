/*
  The bill being made at the counter. Pure functions (tested in tests/bill.test.js);
  money is whole rupees. The open bill is kept on the phone (localStorage) so a reload
  or a dropped call never loses it.
*/
const rupees = n => Math.round(Number(n) || 0);

// One line of the bill from a search result item ({ it, vi } from search.js)
export function lineOf(it, vi, qty = 1) {
  const v = it.vars[vi ?? 0];
  const unitPrice = rupees(v.p);
  return {
    variantId: v.id || `${it.id || it.name}--${v.label || "std"}`, productId: it.id || "",
    name: it.name, ta: it.ta || "", label: v.label || "", vta: v.ta || "",
    qty, unitPrice, amount: unitPrice * qty, img: v.img || it.img || "", color: v.color || "", noPrice: typeof v.p !== "number",
  };
}

// Add lines; the same size again adds to its qty
export function addLines(items, lines) {
  const out = items.map(x => ({ ...x }));
  for (const l of lines) {
    const same = out.find(x => x.variantId === l.variantId);
    if (same) { same.qty += l.qty; same.amount = same.qty * same.unitPrice; }
    else out.push({ ...l });
  }
  return out;
}

export function setQty(items, variantId, qty) {
  return items.flatMap(x => (x.variantId !== variantId ? [x] : qty > 0 ? [{ ...x, qty, amount: qty * x.unitPrice }] : []));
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
