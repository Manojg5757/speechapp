import { canon, isNum, search, sim, UNITS } from "../search.js";
import { soundKey } from "./translit.js";

/*
  parse(alternatives, ctx) → what she meant. Pure: no DOM, no Firestore (PLAN.md §6).

  ctx = { inBill, awaiting: null | "payMode" | "name", customers: [{ id, name, nameTa, aliases, balance }] }

  Result: { intent, score (0..1), text, ... }
    undo                                      "தப்பு"
    closeBill   { payMode? }                  "அவ்வளவுதான்", "மொத்தம்", "பணம்" (when asked how she's paid)
    payMode     { payMode }                   answer to "பணமா, UPI-யா, கடனா?"
    name        { name, customer? }           answer to "யார் பெயர்?"
    credit      { name, customer?, amount }   "முருகன் 250 கடன்"
    payment     { name, customer?, amount }   "முருகன் 200 குடுத்தார்"
    balance     { name, customer }            "முருகன் எவ்வளவு?"
    creditOrPayment { … }                     "முருகன் 250" — ask with two buttons
    addToBill   { items: [{ it, vi, qty, s, alts }] }   "ரெண்டு அரை இஞ்ச் எல்போ, ஒரு டேப்"
    find        { items: [one] }              "எல்போ"
    none                                      nothing understood (→ misses)
*/
export const ACT = 0.8, ASK = 0.5; // ≥ ACT: do it; ASK..ACT: show cards to tap; < ASK: "புரியலை"

// "*" = stem: matches any word starting with it (Tamil adds endings: கடன் → கடனா, கடன்ல)
const K = {
  undo: ["தவறு*", "தப்பு*", "வேண்டாம்", "வேணாம்", "cancel", "undo", "thappu", "thavaru", "vendam", "venam"],
  closeBill: ["அவ்வளவுதான்", "அவ்வளவு தான்", "அவ்ளோதான்", "அவ்ளோ தான்", "அவ்வளவு", "போதும்", "பில் முடி*", "முடிச்சிடு*", "பில் போடு",
    "மொத்தம்*", "total", "bill podu", "avvalavu*", "avlo*", "pothum", "mudi", "motham", "mottham", "that's all", "thats all"],
  credit: ["கடன்*", "கடனா*", "kadan*", "credit", "பாக்கி எழுது*", "baaki ezhuthu", "எழுது*", "ezhuthu*"],
  payment: ["குடுத்த*", "கொடுத்த*", "கட்டின*", "கட்டிட்ட*", "கட்டிட்டா*", "வரவு", "ஜமா", "kuduth*", "koduth*", "kattin*", "kattit*", "paid", "varavu", "jama"],
  balance: ["எவ்வளவு", "எவ்ளோ", "எவ்வளோ", "evlo", "evvalavu", "balance", "பாக்கி", "baaki", "bakki"],
};
const PAY = {
  cash: ["பணம்*", "காசு*", "ரொக்கம்*", "கேஷ்", "cash", "panam", "kaasu", "rokkam"],
  upi: ["upi", "யுபிஐ", "யூபிஐ", "gpay", "ஜிபே", "ஜி பே", "google pay", "phonepe", "போன்பே", "போன் பே", "paytm", "scan", "ஸ்கேன்*"],
  credit: K.credit,
};
// Words that carry no meaning here
export const NOISE = new Set(["சரி", "அம்மா", "ஓகே", "ok", "okay", "sari", "amma", "ரூபாய்", "ரூபா", "rupees", "rupee", "rs", "ரூ",
  "போடு", "podu", "குடு", "kudu", "குடுங்க", "கொடுங்க", "kudunga", "தாங்க", "thaanga", "வேணும்", "venum", "add", "சேர்", "பில்", "bill",
  "ஒரு", "the", "a", "and", "please", "இன்னொரு"]);
const SPLIT = /\s*(?:,|\band\b|\bplus\b|அப்புறம்|appuram|aprom|apram|இன்னும்|innum|அதோட|மற்றும்)\s*/u;

const words = t => String(t || "").toLowerCase().normalize("NFC").replace(/[^\p{L}\p{M}\p{N}.\s'-]/gu, " ").split(/\s+/).filter(Boolean);
function hit(tokens, list) {
  for (const k of list) {
    const ks = k.split(" ");
    for (let i = 0; i + ks.length <= tokens.length; i++) {
      if (ks.every((w, j) => (w.endsWith("*") ? tokens[i + j].startsWith(w.slice(0, -1)) : tokens[i + j] === w))) return { at: i, len: ks.length };
    }
  }
  return null;
}
const strip = (tokens, list) => { const h = hit(tokens, list); return h ? strip([...tokens.slice(0, h.at), ...tokens.slice(h.at + h.len)], list) : tokens; };
const payModeOf = tokens => (hit(tokens, PAY.upi) ? "upi" : hit(tokens, PAY.credit) ? "credit" : hit(tokens, PAY.cash) ? "cash" : null);

// ---- money: "2 50" said as "two fifty" is 250; otherwise the biggest number said
export function amountOf(text) {
  const ns = canon(text, { keepQty: true }).split(" ").filter(isNum).map(Number);
  for (let i = 0; i < ns.length - 1; i++) if (ns[i] < 10 && ns[i] >= 1 && ns[i + 1] >= 10 && ns[i + 1] < 100) ns.splice(i, 2, ns[i] * 100 + ns[i + 1]);
  const n = Math.max(0, ...ns);
  return n > 0 ? Math.round(n) : 0;
}

// ---- customers: fuzzy match on name, Tamil name and nicknames
export function matchCustomer(name, customers = []) {
  const q = canon(name);
  if (!q) return null;
  let best = null;
  for (const c of customers) {
    for (const k of [c.name, c.nameTa, ...(c.aliases || [])].filter(Boolean).map(x => canon(x))) {
      // Tamil adds endings to names: முருகனுக்கு, முருகன்கிட்ட, முருகனோட → முருகன்
      const stem = k.replace(/்$/, "");
      // and she may say it in Tamil when it was typed in English, or the other way round
      const qk = soundKey(q), kk = soundKey(k);
      const s = k === q ? 1
        : [...k].length >= 3 && q.split(" ").some(w => w.startsWith(stem)) ? 0.9
        : qk && kk && (qk === kk || (kk.length >= 4 && qk.split(" ").some(w => w.startsWith(kk)))) ? 0.9
        : Math.max(sim(q, k), sim(qk, kk), ...k.split(" ").map(w => sim(q, w)), ...kk.split(" ").map(w => sim(qk, w)));
      if (!best || s > best.s) best = { c, s };
    }
  }
  return best && best.s >= 0.75 ? best : null;
}
const nameWords = (tokens, ...lists) => {
  let t = tokens;
  for (const l of lists) t = strip(t, l);
  return t.filter(w => !NOISE.has(w) && !isNum(canon(w)) && !/^\d/.test(w)).join(" ");
};

// ---- one item: "ரெண்டு அரை இஞ்ச் எல்போ" → qty 2, PVC elbow ½"
function item(seg) {
  const tk = canon(seg, { keepQty: true }).split(" ").filter(w => w && !NOISE.has(w));
  if (!tk.length) return null;
  const isInt = w => /^\d+$/.test(w);
  const unitAfter = i => UNITS.has(tk[i + 1]);
  let qty = null, rest = [...tk];
  if (isInt(tk[0]) && !unitAfter(0) && tk.length > 1) { qty = +tk[0]; rest = tk.slice(1); }
  else if (isInt(tk[tk.length - 1]) && tk.length > 1) {
    // "எல்போ 2": two elbows, unless 2 is one of the elbow's sizes and no size was said
    const n = tk[tk.length - 1], without = tk.slice(0, -1).join(" ");
    const r = search(without)[0];
    const isSize = r && r.it.multi && r.vi == null && r.it.vars.some(v => v.nums.includes(n));
    if (!isSize) { qty = +n; rest = tk.slice(0, -1); }
  }
  const q = rest.join(" ");
  const rs = search(q);
  if (!rs.length) return { q, qty: qty || 1, saidQty: qty != null, it: null, s: 0, alts: [] };
  const r = rs[0];
  return { q, qty: Math.min(qty || 1, 999), saidQty: qty != null, it: r.it, vi: r.vi, s: r.s, missing: r.missing, alts: rs.slice(1, 3) };
}
const itemScore = x => (!x || !x.it ? 0 : x.s >= 85 ? 0.9 : x.s >= 60 ? 0.65 : 0.3);

// "ரெண்டு எல்போ ஒரு டேப்" (no "and"): split before a number that sits between words
function segments(text) {
  const raw = text.replace(/(\S+?)(?:வும்|யும்|ும்)(?=\s|$)/gu, "$1 ,"); // எல்போவும் டேப்பும் → எல்போ , டேப்ப ,
  const out = [];
  for (const part of raw.split(SPLIT).filter(s => s.trim())) {
    const tk = canon(part, { keepQty: true }).split(" ").filter(Boolean);
    let cur = [];
    tk.forEach((w, i) => {
      const startsNew = /^\d+$/.test(w) && cur.some(x => !isNum(x) && !UNITS.has(x)) && tk[i + 1] && !UNITS.has(tk[i + 1]) && !isNum(tk[i + 1]);
      if (startsNew) { out.push(cur.join(" ")); cur = []; }
      cur.push(w);
    });
    if (cur.length) out.push(cur.join(" "));
  }
  return out.filter(Boolean);
}

export function parseOne(text, ctx = {}) {
  const tokens = words(text);
  const base = { text };
  if (!tokens.length) return { ...base, intent: "none", score: 0 };

  // Answers to a question the app just asked
  if (ctx.awaiting === "payMode") {
    const pm = payModeOf(tokens);
    if (pm) return { ...base, intent: "payMode", payMode: pm, score: 0.95 };
    if (hit(tokens, K.undo)) return { ...base, intent: "undo", score: 0.95 };
  }
  if (ctx.awaiting === "name") {
    if (hit(tokens, K.undo)) return { ...base, intent: "undo", score: 0.95 };
    const name = nameWords(tokens, K.credit);
    if (name) { const m = matchCustomer(name, ctx.customers); return { ...base, intent: "name", name, customer: m && m.c, score: m ? 0.9 : 0.85 }; }
  }

  if (hit(tokens, K.undo)) return { ...base, intent: "undo", score: 0.95 };

  const pm = payModeOf(tokens);
  if (ctx.inBill && (hit(tokens, K.closeBill) || (pm && tokens.length <= 3)))
    return { ...base, intent: "closeBill", payMode: pm, score: 0.9 };

  // Credit book: a name, an amount and a keyword
  const amount = amountOf(text);
  const person = (list, ...more) => {
    const name = nameWords(tokens, list, ...more);
    const m = name ? matchCustomer(name, ctx.customers) : null;
    return { name, customer: m && m.c, known: !!m };
  };
  if (hit(tokens, K.credit) && !ctx.inBill) {
    const p = person(K.credit);
    if (p.name && amount) return { ...base, intent: "credit", amount, ...p, score: p.known ? 0.92 : 0.85 };
  }
  if (hit(tokens, K.payment)) {
    const p = person(K.payment);
    if (p.name && amount) return { ...base, intent: "payment", amount, ...p, score: p.known ? 0.92 : 0.85 };
  }
  if (hit(tokens, K.balance) && !amount) {
    const p = person(K.balance);
    if (p.known) return { ...base, intent: "balance", ...p, score: 0.92 };
  }
  if (!ctx.inBill && hit(tokens, K.closeBill)) return { ...base, intent: "none", score: 0.2 }; // "மொத்தம்" with no bill open

  // Products
  const segs = segments(text);
  const items = segs.map(item).filter(Boolean);
  const found = items.filter(x => x.it);
  // A known customer + an amount and nothing else: credit or payment? Ask.
  if (amount && !found.some(x => x.s >= 85)) {
    const p = person([]);
    if (p.known) return { ...base, intent: "creditOrPayment", amount, ...p, score: 0.7 };
  }
  if (!found.length) return { ...base, intent: "none", score: 0.1, items };

  const anyQty = found.some(x => x.saidQty);
  const score = Math.min(...items.map(itemScore));
  if (anyQty || (ctx.inBill && found.length > 1)) return { ...base, intent: "addToBill", items, score };
  return { ...base, intent: "find", items: [found[0]], score: itemScore(found[0]) };
}

// Run on every recogniser guess; keep the one understood best (the first one on a tie)
export function parse(alternatives, ctx = {}) {
  let best = null;
  for (const t of [].concat(alternatives).filter(Boolean)) {
    const r = parseOne(t, ctx);
    if (!best || r.score > best.score + 1e-9) best = r;
  }
  return best || { intent: "none", score: 0, text: "" };
}
