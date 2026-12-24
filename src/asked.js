import { canon } from "./search.js";
/*
  The owner's "asked for" list, from the `misses` docs with kind "asked". Pure.
  The same thing asked again counts up: most asked first.
*/
const DAY = 86400000;
// back = 0: the last 7 days, 1: the 7 days before…
export const weekOf = (now, back = 0) => ({ from: now - (back + 1) * 7 * DAY, to: now - back * 7 * DAY });
export function groupAsked(rows) {
  const by = new Map();
  for (const r of rows) {
    if (r.kind !== "asked" || !(r.words || r.text)) continue;
    const words = (r.words || r.text).trim(), k = `${canon(words)}|${r.size || ""}`, e = by.get(k) || { words, size: r.size || "", name: r.name || "", n: 0, last: 0, want: new Set() };
    e.n++; e.last = Math.max(e.last, r.at || 0); (r.want || []).forEach(w => e.want.add(w));
    by.set(k, e);
  }
  return [...by.values()].map(e => ({ ...e, want: [...e.want] })).sort((a, b) => b.n - a.n || b.last - a.last);
}
