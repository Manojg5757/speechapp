import { canon, hash } from "./search.js";
/*
  The list of things to buy, and the WhatsApp message for the wholesaler. Pure
  (tested in tests/buylist.test.js). The list is the `reorder` collection.
*/
const UNIT = { kg: "kg", m: "metre", ft: "feet" };

// Something we don't sell yet: kept in her own words
export const freeRow = x => ({ id: "x-" + hash(canon(x.q)), productId: "", name: x.q.charAt(0).toUpperCase() + x.q.slice(1), label: "", qty: x.saidQty ? x.qty : 0, unit: "" });

export const amountText = r => (r.qty > 0 ? `${r.qty}${r.unit ? " " + (UNIT[r.unit] || r.unit) : ""}` : "");
// Not sent yet first, then the newest
export const sortList = rows => [...rows].sort((a, b) => (a.sentAt ? 1 : 0) - (b.sentAt ? 1 : 0) || (b.requestedAt || 0) - (a.requestedAt || 0));
// What the button sends: only what the wholesaler hasn't got yet; when all of it went, all again
export const toSend = rows => { const fresh = rows.filter(r => !r.sentAt); return fresh.length ? fresh : rows; };

export function listText(rows, shopName, now) {
  const date = new Date(now).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
  return [shopName, `Order, ${date}`, "", ...rows.map((r, i) => `${i + 1}. ${r.name}${r.label ? " " + r.label : ""}${r.qty > 0 ? " - " + amountText(r) : ""}`)].filter((l, i) => l || i === 2).join("\n");
}
// With no number, WhatsApp asks who to send it to
export function waLink(phone, text) {
  let d = String(phone || "").replace(/\D/g, "").replace(/^0+/, "");
  if (d.length === 10) d = "91" + d;
  return `https://wa.me/${d.length >= 11 ? d : ""}?text=${encodeURIComponent(text)}`;
}
