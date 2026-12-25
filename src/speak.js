import { canon, isNum } from "./search.js";

/*
  Everything the app says, in one place. It talks like a son helping his mother
  in the shop. Edit freely — e.g. change அம்மா / Amma to அப்பா / Appa.
  "ta" is used when the phone has a Tamil voice, "en" otherwise.
*/
const has = x => x !== undefined && x !== null && x !== "";
export const LINES = {
  ta: {
    greet: "வணக்கம் அம்மா! உங்களுக்கு என்ன உதவி வேணும்?",
    // shelf, box or price can be empty in the sheet: then that part is left out
    found: (item, v) => `அம்மா, ${item} இருக்கு. ${has(v.s) ? `அலமாரி ${v.s}${has(v.b) ? `, பெட்டி ${v.b}` : ""}. ` : has(v.b) ? `பெட்டி ${v.b}. ` : ""}${has(v.p) ? `விலை ${v.p} ரூபாய்.` : v.last ? `போன தடவை ${v.last.price} ரூபாய்க்கு வித்தோம்.` : "விலை இன்னும் போடல."}${has(v.lp) ? ` ஒரு மீட்டர் ${v.lp} ரூபாய்.` : ""}`.trim(),
    missing: m => `அம்மா, ${m} இல்லையே. `,
    options: (name, n, call) => `${call ? "அம்மா, " : ""}${name} ${n} வகையில இருக்கு. `,
    sameShelf: s => (has(s) ? `எல்லாமே அலமாரி ${s}. ` : ""),
    option: (lab, v, showShelf) => `${lab}, ${showShelf && has(v.s) ? `அலமாரி ${v.s}, ` : ""}${has(v.b) ? `பெட்டி ${v.b}, ` : ""}${has(v.p) ? `${v.p} ரூபாய்` : ""}`.replace(/, $/, "") + ".",
    more: n => ` இன்னும் ${n} வகை இருக்கு.`,
    pick: " எது வேணும்னு சொல்லுங்க.",
    notFound: q => `அம்மா, ${q} நம்ம கடையில இல்லையே. வேற பேர்ல சொல்லிப் பாருங்க.`,
    noSpeech: "அம்மா, எதுவும் கேக்கலையே. இன்னொரு தடவை சொல்லுங்க.",
    // billing and credit
    added: (what, total) => `${what} சேர்த்தாச்சு. மொத்தம் ${total} ரூபாய்.`,
    whichSize: name => `${name} எந்த அளவு அம்மா? தொட்டு சொல்லுங்க.`,
    askPay: total => `மொத்தம் ${total} ரூபாய். பணமா, யூபிஐயா, கடனா?`,
    billDone: (total, mode) => `சரி அம்மா. ${total} ரூபாய் ${mode}. பில் முடிஞ்சது.`,
    modes: { cash: "பணம்", upi: "யூபிஐ", credit: "கடன்" },
    askName: "யார் பெயர்ல கடன் அம்மா?",
    newName: name => `${name}, புது பெயர். சரின்னா டிக் அழுத்துங்க.`,
    credit: (name, amt, bal) => `${name} கடன் ${amt} ரூபாய். மொத்த பாக்கி ${bal} ரூபாய்.`,
    payment: (name, amt, bal) => `${name} ${amt} ரூபாய் குடுத்தாங்க. மீதி பாக்கி ${bal} ரூபாய்.`,
    balance: (name, bal) => (bal > 0 ? `${name} பாக்கி ${bal} ரூபாய்.` : `${name} பாக்கி எதுவும் இல்ல.`),
    creditOrPayment: (name, amt) => `${name} ${amt} ரூபாய். கடனா, வரவா?`,
    undone: "சரி அம்மா, அதை எடுத்துட்டேன்.",
    nothingToUndo: "எடுக்க எதுவும் இல்ல அம்மா.",
    notUnderstood: "அம்மா, புரியலை. மறுபடி சொல்லுங்க.",
    emptyBill: "பில்லில் இன்னும் எதுவும் இல்ல அம்மா.",
    notInList: q => `அம்மா, ${q} நம்மகிட்ட இல்ல. குறிச்சு வச்சுட்டேன்.`,
    noted: "குறிச்சு வச்சுட்டேன். ",
    needPrice: what => `${what} விலை இல்ல அம்மா. எவ்வளவு?`,
    howMany: what => `${what} எவ்வளவு வந்துச்சு அம்மா?`,
    ranOut: what => `சரி அம்மா. ${what} வாங்கணும்னு குறிச்சுட்டேன்.`,
    came: what => `சரி அம்மா. ${what} வந்ததை குறிச்சுட்டேன்.`,
    whichOne: "இதுல எது அம்மா? படத்தை தொடுங்க.",
    // the buying list, who sent the customer, the night close
    toBuy: what => `சரி அம்மா. ${what} வாங்கணும்னு குறிச்சுட்டேன்.`,
    buyList: n => (n ? `வாங்க வேண்டியது ${n} பொருள்.` : "வாங்க வேண்டியது எதுவும் இல்ல அம்மா. தீர்ந்து போன பொருளை சொல்லுங்க."),
    howManyBuy: what => `${what} எவ்வளவு வாங்கணும் அம்மா?`,
    askPartner: "யார் அனுப்பினாங்க அம்மா?",
    newPartner: name => `${name}, புது பெயர். என்ன வேலைனு தொடுங்க.`,
    sentBy: name => `சரி அம்மா. ${name} அனுப்பினதா குறிச்சுட்டேன்.`,
    dayTotal: (n, total, cash, upi) => (n ? `இன்னைக்கு ${n} பில். மொத்தம் ${total} ரூபாய். பணம் ${cash}, யூபிஐ ${upi}.` : "இன்னைக்கு இன்னும் பில் எதுவும் போடல அம்மா."),
    dayCount: should => `டிராயர்ல ${should} ரூபாய் இருக்கணும். எண்ணிப் பாருங்க.`,
    askChange: "காலையில டிராயர்ல எவ்வளவு சில்லறை இருந்துச்சு அம்மா?",
    askCounted: "டிராயர்ல எவ்வளவு இருக்கு அம்மா?",
    askTaken: "டிராயர்ல இருந்து எவ்வளவு எடுத்தீங்க அம்மா?",
    dayClosed: (diff, left) => `${diff === 0 ? "சரியா இருக்கு அம்மா!" : diff < 0 ? `${-diff} ரூபாய் குறையுது அம்மா.` : `${diff} ரூபாய் அதிகமா இருக்கு அம்மா.`}${left > 0 ? ` நாளைக்கு ${left} ரூபாய் சில்லறை விடுங்க.` : ""}`,
    sayItsName: "பெயர் சொல்லுங்க அம்மா, நான் தேடித் தரேன்.",
    notInShop: "இது நம்ம கடையில இல்ல அம்மா.",
  },
  en: {
    greet: "Vanakkam amma! Ungalukku enna udhavi venum?",
    found: (item, v) => `Amma, ${item} is here. ${has(v.s) ? `Shelf ${v.s}${has(v.b) ? `, box ${v.b}` : ""}. ` : has(v.b) ? `Box ${v.b}. ` : ""}${has(v.p) ? `Price ${v.p} rupees.` : v.last ? `Last sold at ${v.last.price} rupees.` : "No price set yet."}${has(v.lp) ? ` One metre is ${v.lp} rupees.` : ""}`.trim(),
    missing: m => `Amma, sorry, no ${m}. `,
    options: (name, n, call) => `${call ? "Amma, " : ""}${name} comes in ${n} types. `,
    sameShelf: s => (has(s) ? `All on shelf ${s}. ` : ""),
    option: (lab, v, showShelf) => `${lab}, ${showShelf && has(v.s) ? `shelf ${v.s}, ` : ""}${has(v.b) ? `box ${v.b}, ` : ""}${has(v.p) ? `${v.p} rupees` : ""}`.replace(/, $/, "") + ".",
    more: n => ` And ${n} more.`,
    pick: " Tell me which one you want.",
    notFound: q => `Amma, I couldn't find ${q}. Try another name.`,
    noSpeech: "Amma, I didn't hear anything. Please say it once more.",
    added: (what, total) => `Added ${what}. Total ${total} rupees.`,
    whichSize: name => `Which size of ${name}, Amma? Tap one.`,
    askPay: total => `Total ${total} rupees. Cash, UPI or credit?`,
    billDone: (total, mode) => `OK Amma. ${total} rupees by ${mode}. Bill done.`,
    modes: { cash: "cash", upi: "UPI", credit: "credit" },
    askName: "Credit in whose name, Amma?",
    newName: name => `${name} is a new name. Tap the tick if it's right.`,
    credit: (name, amt, bal) => `${name}, credit ${amt} rupees. Total due ${bal} rupees.`,
    payment: (name, amt, bal) => `${name} paid ${amt} rupees. Still due ${bal} rupees.`,
    balance: (name, bal) => (bal > 0 ? `${name} owes ${bal} rupees.` : `${name} owes nothing.`),
    creditOrPayment: (name, amt) => `${name}, ${amt} rupees. Credit or payment?`,
    undone: "OK Amma, I took that back.",
    nothingToUndo: "Nothing to take back, Amma.",
    notUnderstood: "Amma, I didn't get that. Please say it again.",
    emptyBill: "The bill is empty, Amma.",
    notInList: q => `Amma, we don't have ${q}. I've noted it.`,
    noted: "I've noted it. ",
    needPrice: what => `${what} has no price, Amma. How much is it?`,
    howMany: what => `How many ${what} came, Amma?`,
    ranOut: what => `OK Amma. I've noted that ${what} must be ordered.`,
    came: what => `OK Amma. I've noted that ${what} came.`,
    whichOne: "Which of these is it, Amma? Tap the picture.",
    toBuy: what => `OK Amma. ${what} is on the buying list.`,
    buyList: n => (n ? `${n} things to buy.` : "Nothing to buy, Amma. Tell me what ran out."),
    howManyBuy: what => `How many ${what} should we buy, Amma?`,
    askPartner: "Who sent them, Amma?",
    newPartner: name => `${name} is a new name. Tap what work they do.`,
    sentBy: name => `OK Amma. I've noted that ${name} sent them.`,
    dayTotal: (n, total, cash, upi) => (n ? `${n} bills today. Total ${total} rupees. Cash ${cash}, UPI ${upi}.` : "No bills yet today, Amma."),
    dayCount: should => `The drawer should have ${should} rupees. Please count it.`,
    askChange: "How much change was in the drawer this morning, Amma?",
    askCounted: "How much is in the drawer, Amma?",
    askTaken: "How much did you take from the drawer, Amma?",
    dayClosed: (diff, left) => `${diff === 0 ? "All correct, Amma!" : diff < 0 ? `${-diff} rupees short, Amma.` : `${diff} rupees extra, Amma.`}${left > 0 ? ` Leave ${left} rupees as change for tomorrow.` : ""}`,
    sayItsName: "Say its name, Amma, and I will find it.",
    notInShop: "This is not in our shop, Amma.",
  },
};

/*
  How sizes are said, the way people say them at a hardware counter in Tamil Nadu:
  "16 ஆம்ப்ஸ்", "ஒன்றரை ஸ்கொயர்", "முக்கால் இன்ச்", "9 வாட்ஸ்", "ஒரு கிலோ".
  (A Tamil voice reads "ஆம்ப்" like "ஆம்", so it's always "ஆம்ப்ஸ்".)
*/
const SAY = {
  en: {
    frac: { "0.5": "half", "0.25": "quarter", "0.75": "three fourth", "1.5": "one and a half", "2.5": "two and a half" },
    fracUnits: new Set(["inch", "kg", "l", "sqmm"]),
    unit: { inch: "inch", ft: "feet", mm: "mm", sqmm: "square mm", ml: "ml", l: "litre", w: "watts", a: "amps", kg: "kg", g: "grams", m: "metre" },
    word: {},
    one: "one",
  },
  ta: {
    frac: { "0.5": "அரை", "0.25": "கால்", "0.75": "முக்கால்", "1.5": "ஒன்றரை", "2.5": "இரண்டரை", "1.25": "ஒன்னேகால்" },
    fracUnits: null, // every unit: "அரை கிலோ", "ஒன்றரை ஸ்கொயர்"
    unit: { inch: "இன்ச்", ft: "அடி", mm: "எம்எம்", sqmm: "ஸ்கொயர்", ml: "எம்எல்", l: "லிட்டர்", w: "வாட்ஸ்", a: "ஆம்ப்ஸ்", kg: "கிலோ", g: "கிராம்", m: "மீட்டர்" },
    // English words that turn up in size labels
    word: { socket: "சாக்கெட்", sockets: "சாக்கெட்", way: "வே", pin: "பின்", core: "கோர்", pack: "பாக்கெட்", black: "கருப்பு", red: "சிவப்பு",
            blue: "நீலம்", green: "பச்சை", white: "வெள்ளை", yellow: "மஞ்சள்" },
    one: "ஒரு", // "ஒரு இன்ச்", "ஒரு கிலோ" — not "ஒன்று இன்ச்"
  },
};

// '¾"' → "முக்கால் இன்ச்" / "three fourth inch";  "16A" → "16 ஆம்ப்ஸ்" / "16 amps";  "Black" → "கருப்பு"
export function sayLabel(label, taLabel, lang) {
  if (lang === "ta" && taLabel) return taLabel;
  const L = SAY[lang], c = canon(label);
  if (!/\d/.test(c)) return sayWords(label, L); // "Black" → "கருப்பு" (when no Tamil label is set)
  const tk = c.split(" ");
  return tk.map((t, i) => {
    const next = tk[i + 1];
    if (isNum(t)) {
      const isUnit = next && next in L.unit;
      if (L.frac[t] && isUnit && (!L.fracUnits || L.fracUnits.has(next))) return L.frac[t];
      if (t === "1" && isUnit) return L.one;
      return t;
    }
    return L.unit[t] || L.word[t] || t;
  }).join(" ");
}
const sayWords = (label, L) => String(label).split(/(\s+)/).map(w => L.word[w.toLowerCase()] || w).join("");

export const line = (lang, key, ...args) => {
  const l = LINES[lang][key];
  return typeof l === "function" ? l(...args) : l;
};

export function speechText(r, picked, lang) {
  const { it } = r, L = LINES[lang];
  const name = lang === "ta" ? it.ta || it.name : it.name;
  const vi = picked ?? r.vi;

  if (vi != null) {
    const v = it.vars[vi];
    return L.found(v.label ? `${name} ${sayLabel((picked == null && r.said) || v.label, r.said && picked == null ? "" : v.ta, lang)}` : name, v); // in the measure she asked in
  }

  // No variant named: say what's missing, then read out every option
  const vs = it.vars, sameShelf = vs.every(v => v.s === vs[0].s), MAX = 5;
  let t = r.missing ? L.missing(sayLabel(r.missing, "", lang)) + (r.noted ? L.noted : "") : "";
  t += L.options(name, vs.length, !r.missing); // "அம்மா" once, at the start
  if (sameShelf) t += L.sameShelf(vs[0].s);
  t += vs.slice(0, MAX).map(v => L.option(sayLabel(v.label, v.ta, lang), v, !sameShelf)).join(" ");
  if (vs.length > MAX) t += L.more(vs.length - MAX);
  return t + L.pick;
}

// Prefer a male voice (he's the son); fall back to whatever the phone has
const MALE = /valluvar|ravi|prabhat|hemant|\bmale\b/i;
function pickVoice(voices, langRe) {
  const vs = voices.filter(v => langRe.test(v.lang));
  return vs.find(v => MALE.test(v.name) && !/female/i.test(v.name)) || vs[0];
}

export const hasTamilVoice = () => {
  try { return speechSynthesis.getVoices().some(v => /^ta/i.test(v.lang)); } catch (e) { return false; }
};

export function speak(text, wantTamil, onstart) {
  try {
    const ss = window.speechSynthesis; if (!ss) return;
    ss.cancel();
    const u = new SpeechSynthesisUtterance(text);
    const voices = ss.getVoices();
    const ta = wantTamil && pickVoice(voices, /^ta/i);
    if (ta) { u.voice = ta; u.lang = ta.lang; }
    else { const en = pickVoice(voices, /en.IN/i); if (en) u.voice = en; u.lang = "en-IN"; }
    u.rate = 0.9;
    if (onstart) u.onstart = onstart;
    ss.speak(u);
  } catch (e) {}
}

// Said after the main answer: the advice stored with a product, in the language it is written in
export function speakNext(text) {
  try {
    const ss = window.speechSynthesis; if (!ss || !text) return;
    const u = new SpeechSynthesisUtterance(text), v = pickVoice(ss.getVoices(), /[\u0B80-\u0BFF]/.test(text) ? /^ta/i : /en.IN/i);
    if (v) { u.voice = v; u.lang = v.lang; } else u.lang = /[\u0B80-\u0BFF]/.test(text) ? "ta-IN" : "en-IN";
    u.rate = 0.9; ss.speak(u);
  } catch (e) {}
}
// "2.5" + "kg" → "இரண்டரை கிலோ" / "two and a half kg"
export const sayAmount = (n, unit, lang) => (unit ? sayLabel(`${n} ${unit}`, "", lang) : String(n));

// Voices load a moment after the page; wait for them (or give up after 1.5 s)
export const voicesReady = () => new Promise(res => {
  try {
    if (speechSynthesis.getVoices().length) return res();
    speechSynthesis.addEventListener("voiceschanged", () => res(), { once: true });
  } catch (e) { return res(); }
  setTimeout(res, 1500);
});
try { speechSynthesis.getVoices(); } catch (e) {}
