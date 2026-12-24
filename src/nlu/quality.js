import { soundKey } from "./translit.js";

/*
  The quality people ask for: "நல்ல எல்போ", "cheap tap", "finolex pipe".
  These words are taken out before looking for the product, and counted for the owner.
  Pure. "*" = any ending. Brand names come from the product sheet (setBrands).
*/
const WANT = {
  good: ["நல்ல*", "தரமான*", "ஒசத்தி*", "nalla*", "tharamana", "good", "best", "quality", "first quality", "premium"],
  cheap: ["மலிவ*", "விலை குறை*", "குறைஞ்ச விலை", "சீப்*", "cheap*", "low price", "malivu", "kammi vilai"],
  strong: ["கெட்டி*", "ஹெவி*", "ஸ்ட்ராங்*", "heavy", "strong", "thick", "ketti*"],
  isi: ["isi", "ஐஎஸ்ஐ"],
  branded: ["கம்பெனி*", "பிராண்ட்*", "company", "branded", "brand"],
  local: ["லோக்கல்*", "local"],
};
export const WANT_LABEL = { good: "good quality", cheap: "low price", strong: "heavy / strong", isi: "ISI mark", branded: "branded", local: "local make" };
const sound = s => soundKey(s.toLowerCase().replace(/x/g, "ks"));
let brands = new Map();
export function setBrands(names) {
  brands = new Map();
  for (const n of names) for (const b of String(n).split("/").map(x => x.trim())) if (/^[A-Za-z][\w&-]{3,}$/.test(b) && !/^local$/i.test(b)) brands.set(sound(b), b);
}

// → { rest, want: ["good", "brand Finolex"] }
export function splitQuality(text) {
  let tk = String(text || "").toLowerCase().normalize("NFC").split(/\s+/).filter(Boolean);
  const want = [];
  for (const [k, list] of Object.entries(WANT)) for (const p of list) {
    const ps = p.split(" ");
    for (let i = 0; i + ps.length <= tk.length; i++) {
      if (!ps.every((w, j) => (w.endsWith("*") ? tk[i + j].startsWith(w.slice(0, -1)) : tk[i + j] === w))) continue;
      tk.splice(i, ps.length); if (!want.includes(k)) want.push(k); i--;
    }
  }
  tk = tk.filter(w => { const b = brands.get(sound(w)); if (b && w.length > 3) { want.push("brand " + b); return false; } return true; });
  return { rest: tk.join(" "), want };
}
