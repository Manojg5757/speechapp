import { canon, isNum, search, sim, stripSize, UNITS, isPin } from "../search.js";
import { soundKey } from "./translit.js";
import { splitQuality } from "./quality.js";
import { amountsIn, convert, r2 } from "../measure.js";

/*
  parse(alternatives, ctx) → what she meant. Pure: no DOM, no Firestore (PLAN.md §6).

  ctx = { inBill, awaiting: null | "payMode" | "name" | "price" | "partner" | "buy", customers: [{ id, name, nameTa, aliases, balance }], partners: [the same] }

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
    outOfStock  { items }                     "டேப் தீர்ந்துடுச்சு", "tape is finished"
    arrival     { items }                     "20 பைப் வந்துச்சு", "20 pipes came"
    price       { price }                     answer to "விலை எவ்வளவு?"
    dayClose                                  "இன்னைக்கு கணக்கு", "close the day"
    buy         { items }                     "10 எல்போ வாங்கணும்"; on the list's own page just "10 எல்போ". An item we don't sell has free: true
    buyList                                   "வாங்கற லிஸ்ட்"
    sentBy      { name, customer? }           "பிளம்பர் முருகன் அனுப்பினார்" (with a bill open)
  An item: { it, vi, qty, saidQty, loose, s, safe, said, missing, want: ["good"], extra: ["…"], alts }
    none                                      nothing understood (→ misses)
*/
export const ACT = 0.8, ASK = 0.5; // ≥ ACT: do it; ASK..ACT: show cards to tap; < ASK: "புரியலை"

// "*" = stem: matches any word starting with it (Tamil adds endings: கடன் → கடனா, கடன்ல)
const K = {
  undo: ["தவறு*", "தப்பு*", "வேண்டாம்", "வேணாம்", "cancel", "undo", "thappu", "thavaru", "vendam", "venam"],
  closeBill: ["அவ்வளவுதான்", "அவ்வளவு தான்", "அவ்ளோதான்", "அவ்ளோ தான்", "அவ்வளவு", "போதும்", "பில் முடி*", "முடிச்சிடு*", "பில் போடு",
    "மொத்தம்*", "total", "bill podu", "avvalavu*", "avlo*", "pothum", "mudi", "motham", "mottham", "close bill", "bill close", "close the bill", "that's all", "thats all"],
  credit: ["கடன்*", "கடனா*", "kadan*", "credit", "பாக்கி எழுது*", "baaki ezhuthu", "எழுது*", "ezhuthu*"],
  payment: ["குடுத்த*", "கொடுத்த*", "கட்டின*", "கட்டிட்ட*", "கட்டிட்டா*", "வரவு", "ஜமா", "kuduth*", "koduth*", "kattin*", "kattit*", "paid", "varavu", "jama"],
  out: ["தீர்ந்த*", "தீந்த*", "தீர்ந்து*", "முடிஞ்ச*", "முடிஞ்சு*", "முடிந்த*", "காலி*", "இல்ல", "இல்லை", "out of stock", "finished", "over", "empty", "theernth*", "theendh*", "mudinj*", "kaali*", "illa", "illai"], // not "இல்லையா?": that's a question
  came: ["ஸ்டாக் வந்த*", "வந்துச்சு*", "வந்துடுச்சு*", "வந்தது*", "வந்தாச்சு*", "வந்திருக்கு*", "வந்துருக்கு*", "வந்திச்சு*", "came", "arrived", "received", "vanth*", "vandh*", "vanduch*"],
  day: ["இன்னை* கணக்கு*", "இன்னி* கணக்கு*", "இன்று கணக்கு*", "இன்றை* கணக்கு*", "இன்னை* மொத்தம்*", "இன்னை* வியாபாரம்*", "இன்னை* விற்பனை*", "நாள் கணக்கு*", "கணக்கு முடி*", "கணக்கு பாரு*", "கணக்கு பார்*", "கணக்கு காட்டு*",
    "கடை மூடு*", "கடையை மூடு*", "கடை சாத்து*", "கடையை சாத்து*", "innai* kanak*", "inni* kanak*", "kanakku mudi*", "kadai moodu*", "kadai mudu*",
    "today's account*", "today account*", "todays account*", "today's sale*", "today sale*", "todays sale*", "today's total", "today total", "todays total", "today's cash", "close the day", "day close", "night close", "close the shop", "close shop"],
  buy: ["வாங்கணு*", "வாங்கனு*", "வாங்க வேண்*", "வாங்கவேண்*", "ஆர்டர்*", "vaanganu*", "vanganu*", "need to buy", "have to buy", "must buy", "to buy", "buy", "order"],
  list: ["லிஸ்ட்*", "list", "buying"],
  sentBy: ["அனுப்பின*", "அனுப்புன*", "அனுப்பிச்ச*", "அனுப்பி வெச்ச*", "அனுப்பி வச்ச*", "anuppin*", "anupin*", "anuppun*", "sent by", "sent"],
  balance: ["எவ்வளவு", "எவ்ளோ", "எவ்வளோ", "evlo", "evvalavu", "balance", "பாக்கி", "baaki", "bakki"],
};
const PAY = {
  cash: ["பணம்*", "காசு*", "ரொக்கம்*", "கேஷ்", "cash", "panam", "kaasu", "rokkam"],
  upi: ["upi", "யுபிஐ", "யூபிஐ", "gpay", "ஜிபே", "ஜி பே", "google pay", "phonepe", "போன்பே", "போன் பே", "paytm", "scan", "ஸ்கேன்*"],
  credit: K.credit,
};
const TRADE = ["பிளம்பர்*", "பிளம்ப*", "எலக்ட்ரீசிய*", "எலக்ட்ரிசிய*", "மெக்கானிக்*", "plumber*", "electrician*", "mechanic*"];
const SHOW = new Set(["என்ன", "காட்டு", "காட்டுங்க", "பாரு", "பார்க்கணும்", "அனுப்பு", "அனுப்புங்க", "வாங்கற", "வாங்குற", "வாங்கும்", "show", "me", "my", "open", "send", "see", "what", "to", "enna", "kaattu", "vaangara"]);
// Words that carry no meaning here
export const NOISE = new Set(["சரி", "அம்மா", "ஓகே", "ok", "okay", "sari", "amma", "ரூபாய்", "ரூபா", "rupees", "rupee", "rs", "ரூ",
  "போடு", "podu", "குடு", "kudu", "குடுங்க", "கொடுங்க", "kudunga", "தாங்க", "thaanga", "வேணும்", "venum", "add", "சேர்", "பில்", "bill",
  "ஒரு", "is", "are", "has", "have", "got", "we", "i", "need", "want", "வேண்டும்", "இருக்கா", "irukka", "the", "a", "and", "please", "இன்னொரு"]);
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

const COIL = /^(coils?|bundles?|காயில்|சுருள்|பண்டல்)$/;
// Words said with the item that aren't its name or a size: maybe a quality we don't know yet
function extraWords(q, it) {
  const known = new Set(it.keys.flatMap(k => k.split(" ")));
  return stripSize(q).split(" ").filter(w => [...w].length > 1 && !isNum(w) && !known.has(w) && !known.has(w.replace(/s$/, ""))
    && ![...known].some(k => k.startsWith(w) || ([...k].length > 3 && sim(k, w) >= 0.7)));
}

// ---- one item: "ரெண்டு அரை இஞ்ச் எல்போ" → qty 2, PVC elbow ½"
function item(seg) {
  const q0 = splitQuality(seg), clear = t => canon(t, { keepQty: true }).split(" ").filter(w => w && !NOISE.has(w));
  let tk = clear(q0.rest), want = q0.want;
  if (!tk.some(w => !isNum(w))) { tk = clear(seg); want = []; } // "local" alone may be a name
  if (!tk.length) return null;
  const noCoil = tk.filter(w => !COIL.test(w)), coil = noCoil.length < tk.length && noCoil.some(w => !isNum(w) && !UNITS.has(w));
  if (coil) tk = noCoil;
  const seen = (r, q) => ({ it: r.it, vi: r.vi, s: r.s, safe: r.safe, said: r.said, missing: r.missing, want, extra: extraWords(q, r.it) });

  // Sold by the metre, foot or kilo: the number is how much. A coil can be cut: "10 metre wire"
  for (const a of amountsIn(tk)) {
    const q = a.rest.join(" "), rs = q ? search(q) : [], r = rs[0];
    if (!r || !r.safe || r.s < 60) continue;
    const v = r.it.vars[r.vi ?? 0];
    if (r.it.vars.some(x => x.full.some(f => ` ${f} `.includes(` ${a.n} ${a.unit} `)))) continue; // it's one of the sizes ("6 kg" pipe)
    const cut = v.by === "coil", n = convert(a.n, a.unit, cut ? "m" : v.by);
    if (n == null || n <= 0) continue;
    const whole = cut && v.len && n === v.len;
    return { q, qty: whole ? 1 : Math.min(n, 9999), saidQty: true, loose: cut && !whole, ...seen(r, q), alts: rs.slice(1, 3) };
  }
  const isInt = w => /^\d+$/.test(w);
  const unitAfter = i => UNITS.has(tk[i + 1]);
  let qty = null, rest = [...tk];
  if (isInt(tk[0]) && !unitAfter(0) && !isPin(tk[1]) && tk.length > 1) { qty = +tk[0]; rest = tk.slice(1); }
  else if (isInt(tk[tk.length - 1]) && tk.length > 1) {
    // "எல்போ 2": two elbows, unless 2 is one of the elbow's sizes and no size was said
    const n = tk[tk.length - 1], without = tk.slice(0, -1).join(" ");
    const r = search(without)[0];
    const isSize = r && r.it.multi && r.vi == null && r.it.vars.some(v => v.nums.includes(n));
    if (!isSize) { qty = +n; rest = tk.slice(0, -1); }
  }
  const q = rest.join(" ");
  const rs = search(q);
  if (!rs.length) return { q, qty: qty || 1, saidQty: qty != null, it: null, s: 0, safe: false, want, extra: [], alts: [] };
  const r = rs[0];
  return { q, qty: Math.min(qty || 1, 999), saidQty: qty != null, ...seen(r, q), alts: rs.slice(1, 3) };
}
const itemScore = x => (!x || !x.it ? 0 : !x.safe ? 0.3 : x.s >= 85 ? 0.9 : x.s >= 60 ? 0.65 : 0.3);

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

// "teflon tape 20 wall putty 5": a list is also said with the number after each item
function numbersLast(text) {
  const tk = canon(text, { keepQty: true }).split(" "), count = i => /^\d+$/.test(tk[i]) && !UNITS.has(tk[i + 1]);
  if (isNum(tk[0]) || !count(tk.length - 1)) return [text];
  const out = [[]];
  tk.forEach((w, i) => { out.at(-1).push(w); if (count(i) && i < tk.length - 1 && (!isNum(tk[i + 1]) || UNITS.has(tk[i + 2]))) out.push([]); });
  return out.map(x => x.join(" "));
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

  if (ctx.awaiting === "partner" && !hit(tokens, K.undo)) {
    const name = nameWords(tokens, K.sentBy, TRADE), m = name && matchCustomer(name, ctx.partners);
    if (name) return { ...base, intent: "name", name, customer: m && m.c, score: m ? 0.9 : 0.85 };
  }

  if (ctx.awaiting === "price" && !hit(tokens, K.undo)) {
    const price = amountOf(text);
    if (price) return { ...base, intent: "price", price, score: 0.95 };
  }

  if (hit(tokens, K.undo)) return { ...base, intent: "undo", score: 0.95 };
  if (hit(tokens, K.day)) return { ...base, intent: "dayClose", score: 0.95 };

  // Who sent this customer
  if (ctx.inBill && hit(tokens, K.sentBy)) {
    const name = nameWords(tokens, K.sentBy, TRADE), m = name && matchCustomer(name, ctx.partners);
    return { ...base, intent: "sentBy", name, customer: m && m.c, score: 0.9 };
  }

  // The buying list: "10 எல்போ வாங்கணும்". On the list's own page the item alone is enough.
  if ((ctx.awaiting === "buy" || hit(tokens, K.buy) || hit(tokens, K.list)) && !hit(tokens, K.came)) {
    const parts = text.split(SPLIT).map(p => strip(strip(strip(words(p), K.buy), K.list), K.out).filter(w => !SHOW.has(w) && !NOISE.has(w)).join(" ")).filter(Boolean);
    if (!parts.length) return { ...base, intent: "buyList", score: 0.9 };
    if (ctx.awaiting === "buy" || hit(tokens, K.buy)) {
      const items = parts.flatMap(numbersLast).flatMap(segments).map(item).filter(x => x && /\p{L}/u.test(x.q)).map(x => (x.it && x.safe && x.s >= 60 && !x.missing && !(x.extra || []).length ? x : { ...x, it: null, free: true }));
      if (items.length) return { ...base, intent: "buy", items, score: 0.9 };
      if (ctx.awaiting === "buy") return { ...base, intent: "none", score: 0.1 };
    }
  }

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

  // Stock: something ran out, or a delivery came
  for (const [list, intent] of [[K.came, "arrival"], [K.out, "outOfStock"]]) {
    if (!hit(tokens, list)) continue;
    const items = segments(strip(tokens, [...list, "ஸ்டாக்", "stock"]).join(" ")).map(item).filter(Boolean), known = items.filter(x => x.it && x.safe && x.s >= 55);
    if (known.length) return { ...base, intent, items: known, score: 0.9 };
    if (items.length) return { ...base, intent: "none", score: 0.1, items };
  }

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
