import { canon, isNum } from "./search.js";
/*
  Things sold by the metre, foot or kilo, and coils sold whole or loose. Pure.
  soldBy(unit text) → "m" | "ft" | "kg" | "coil" | ""   ("length (6 m)" is a piece: "")
*/
export function soldBy(u) {
  const t = String(u || "").toLowerCase().trim().replace(/^(per|1|one)\s+/, "");
  if (/^(coil|bundle|காயில்|சுருள்)/.test(t)) return "coil";
  if (/^(m|mtr|met(er|re)s?|மீட்டர்)\b|^மீட்டர்/.test(t)) return "m";
  if (/^(ft|feet|foot)\b|^அடி/.test(t)) return "ft";
  if (/^(kgs?|kilos?|kilograms?)\b|^கிலோ/.test(t)) return "kg";
  return "";
}
// "House Wire 1.5 sq mm (90 m)" → 90
export function coilLength(...texts) {
  for (const t of texts) { const m = canon(t).match(/(\d+(?:\.\d+)?) m\b/); if (m && +m[1] >= 5) return +m[1]; }
  return 0;
}
export const r2 = n => Math.round(n * 100) / 100;
const TO = { "m>m": 1, "ft>ft": 1, "kg>kg": 1, "g>kg": 0.001, "ft>m": 0.3048, "m>ft": 1 / 0.3048 };
export const convert = (n, from, to) => (TO[`${from}>${to}`] ? r2(n * TO[`${from}>${to}`]) : null);

// Amounts said in a sentence: "2 0.5 kg" (ரெண்டு அரை கிலோ) → 2.5 kg. Each with the words left without it.
export function amountsIn(tk) {
  const out = [];
  tk.forEach((w, i) => {
    if (!isNum(w) || !["m", "ft", "kg", "g"].includes(tk[i + 1])) return;
    const whole = +w < 1 && i > 0 && /^\d+$/.test(tk[i - 1]);
    out.push({ n: +w + (whole ? +tk[i - 1] : 0), unit: tk[i + 1], rest: [...tk.slice(0, i - (whole ? 1 : 0)), ...tk.slice(i + 2)] });
  });
  return out;
}
export const stepOf = unit => (unit === "kg" ? 0.25 : 1);
