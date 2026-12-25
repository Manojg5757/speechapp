/*
  The night close: what the day's bills add up to, and what should be in the drawer. Pure
  (tested in tests/day.test.js); money is whole rupees.

  A shop day starts at 4 in the morning, so closing after midnight still counts as that day.
  A close is a write-once `ledger` entry, kind "dayclose", with the id "close-2026-12-24-<time>":
  the ids sort by day, so the last few weeks can be read without an index or a new rule.
*/
const CUT = 4;
const two = n => String(n).padStart(2, "0");
const shopDate = at => { const d = new Date(at); d.setHours(d.getHours() - CUT); return d; };
export function dayStart(now, back = 0) {
  const d = shopDate(now);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - back, CUT).getTime();
}
export const dayKey = at => { const d = shopDate(at); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`; };
export const closeId = (at, extra = "") => `close-${dayKey(at)}-${at}${extra}`;

const undoneIn = rows => new Set(rows.map(r => r.reversedId).filter(Boolean));

// Bills and credit-book entries of one day → its totals, and what sold (most money first)
export function sumDay(bills, ledger = []) {
  const s = { bills: 0, total: 0, cash: 0, upi: 0, credit: 0, paidBack: 0, items: [] }, by = new Map(), undone = undoneIn(ledger);
  for (const b of bills) {
    if (b.status === "void") continue;
    s.bills++; s.total += b.total;
    if (["cash", "upi", "credit"].includes(b.payMode)) s[b.payMode] += b.total;
    for (const x of b.items || []) {
      const e = by.get(x.variantId) || { variantId: x.variantId, productId: x.productId, name: x.name, label: x.label || "", unit: x.unit || "", qty: 0, amount: 0 };
      e.qty = Math.round((e.qty + x.qty) * 100) / 100; e.amount += x.amount;
      by.set(x.variantId, e);
    }
  }
  for (const e of ledger) if (e.kind === "payment" && !undone.has(e.id)) s.paidBack += e.amount; // old credit paid today
  s.items = [...by.values()].sort((a, b) => b.amount - a.amount);
  return s;
}

// start = the change kept in the drawer that morning, out = money taken from the drawer today
export const drawer = ({ start = 0, cash = 0, paidBack = 0, out = 0 }) => Math.max(0, start + cash + paidBack - out);

// Counted against what should be there. The same change stays for tomorrow; the rest is put away.
export function settle(counted, should, start) {
  const left = Math.min(counted, start || 0);
  return { diff: counted - should, left, take: counted - left };
}

// The closes that stand: one a day (the last count), newest day first
export function closings(rows) {
  const undone = undoneIn(rows), by = new Map();
  for (const r of rows) {
    if (r.kind !== "dayclose" || undone.has(r.id)) continue;
    if (!by.has(r.day) || by.get(r.day).at < r.at) by.set(r.day, r);
  }
  return [...by.values()].sort((a, b) => (a.day < b.day ? 1 : -1));
}
// This morning's change = what the last close left. null: never closed yet, so ask once.
export const morningChange = (rows, today) => { const c = closings(rows).find(r => r.day < today); return c ? c.left : null; };
// Today's close still holds only if nothing was sold, undone or paid after it
export const closedToday = (rows, today, sum) => closings(rows).find(r => r.day === today && ["total", "cash", "upi", "paidBack"].every(k => r[k] === sum[k])) || null;
