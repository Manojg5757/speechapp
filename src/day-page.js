import { closedToday, dayKey, dayStart, drawer, morningChange, settle, sumDay } from "./day.js";
import { saveClose, watchDay } from "./shop.js";
import { ITEMS } from "./search.js";
import { productImage } from "./icons.js";

/*
  The night close, on one page: what was sold, what should be in the drawer, and one
  question: does it match? ui = the counter's sheets, number keys, voice and Undo.
*/
const $ = id => document.getElementById(id);
const UNIT = { kg: "கிலோ", m: "மீட்டர்", ft: "அடி" };
let ui, data = null, from = 0, stop = null, mine = { day: "" }, again = false, spoken = true, sayTimer = 0;

// The morning's change and the money taken out are typed before the close: kept on the phone until then
const KEY = "dayDrawer";
function load(day) {
  if (mine.day === day) return;
  try { mine = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { mine = {}; }
  if (mine.day !== day) mine = { day };
}
const keep = more => { mine = { ...mine, ...more }; try { localStorage.setItem(KEY, JSON.stringify(mine)); } catch (e) {} };

export function initDay(helpers) {
  ui = helpers;
  $("dayPanel").addEventListener("click", e => {
    const b = e.target.closest("[data-day]"); if (!b) return;
    ({ start: () => askStart(openDay), out: askOut, same: () => finish(now().should), count: askCount, done: ui.closeSheet,
      again: () => { again = true; openDay(); }, buy: ui.openBuy })[b.dataset.day]();
  });
}

export function openDay(aloud = false) {
  const start = dayStart(Date.now());
  if (start !== from) {
    if (stop) stop();
    from = start; data = null; again = false;
    stop = watchDay(from, d => { data = d; draw(); });
  }
  load(dayKey(from + 1));
  ui.openSheet("dayPanel");
  if (aloud === true) spoken = false;
  draw();
}

function now() {
  const sum = sumDay(data.bills, data.ledger), rows = [...data.closes, ...data.ledger], day = dayKey(from + 1);
  const start = mine.start != null ? mine.start : morningChange(rows, day), out = mine.out || 0;
  return { sum, day, start, out, should: drawer({ start: start || 0, cash: sum.cash, paidBack: sum.paidBack, out }), closed: again ? null : closedToday(rows, day, sum) };
}

const line = (ta, en, amount, cls = "") => `<li class="${cls}"><span>${ta}<small>${en}</small></span>${amount}</li>`;
const money = (n, sign = "") => `<b>${sign}${ui.rupee(n)}</b>`;
const edit = (act, text) => `<button class="d-edit" data-day="${act}">${text} ✎</button>`;

function draw() {
  if (!data || $("dayPanel").hidden) return;
  const d = now(), s = d.sum, c = d.closed;
  const top = `<div class="d-total"><p class="sheet-total"><span>இன்னைக்கு வியாபாரம்<br>Sales today</span><b>${ui.rupee(s.total)}</b></p>
    <p class="d-ways"><span class="cash">பணம்<small>Cash</small><b>${ui.rupee(s.cash)}</b></span><span class="upi">ஜிபே<small>UPI</small><b>${ui.rupee(s.upi)}</b></span>${s.credit ? `<span class="credit">கடன்<small>Credit</small><b>${ui.rupee(s.credit)}</b></span>` : ""}</p></div>`;
  $("dayPanel").innerHTML = (c ? result(c) + top : top + count(d)) + sold(s) + buy() + (data.saved && !navigator.onLine ? `<p class="sheet-note">இன்டர்நெட் இல்ல: இந்த ஃபோன்ல இருக்கிறது மட்டும்<small>No internet: only what this phone knows</small></p>` : "");
  if (spoken) return;
  clearTimeout(sayTimer); // the phone's saved copy comes first, the full day a moment later
  sayTimer = setTimeout(() => {
    if (spoken || $("dayPanel").hidden) return;
    spoken = true; const x = now();
    ui.sayAll(["dayTotal", x.sum.bills, x.sum.total, x.sum.cash, x.sum.upi], !x.closed && x.start != null && ["dayCount", x.should]);
  }, data.saved && navigator.onLine ? 1500 : 0);
}

function count({ sum, start, out, should }) {
  // The first night only: nobody has told the app what the drawer starts with
  if (start == null) return `<div class="d-card"><p class="sheet-q">காலையில டிராயர்ல எவ்வளவு சில்லறை இருந்துச்சு?<small>How much change was in the drawer this morning?</small></p>
    <button class="big-ok" data-day="start">தொகை போடுங்க<small>Enter the amount</small></button></div>`;
  return `<div class="d-card"><p class="sheet-total"><span>டிராயர்ல இருக்க வேண்டியது<br>The drawer should have</span><b>${ui.rupee(should)}</b></p>
    <p class="sheet-q">எண்ணிப் பாருங்க. சரியா இருக்கா?<small>Count the money. Is it right?</small></p>
    ${ui.inBill() ? `<p class="miss">ஒரு பில் இன்னும் முடியல<small>One bill is still open</small></p>` : ""}
    <button class="big-ok" data-day="same">✓ சரியா இருக்கு<small>Yes, it matches</small></button>
    <button class="big-other" data-day="count">இல்ல, எண்ணினதை போடுறேன்<small>No, I'll enter what I counted</small></button>
    <ul class="d-lines">${line("காலை சில்லறை", "Change this morning", edit("start", ui.rupee(start)))}${line("பணம் வியாபாரம்", "Cash sales", money(sum.cash, "+ "))}${sum.paidBack ? line("பழைய கடன் வந்தது", "Old credit paid", money(sum.paidBack, "+ ")) : ""}${line("டிராயர்ல இருந்து எடுத்தது", "Taken out today", edit("out", (out ? "− " : "") + ui.rupee(out)))}</ul></div>`;
}

function result(c) {
  const word = c.diff === 0 ? ["சரியா இருக்கு!", "All correct"] : c.diff < 0 ? [`${ui.rupee(-c.diff)} குறையுது`, `${ui.rupee(-c.diff)} short`] : [`${ui.rupee(c.diff)} அதிகமா இருக்கு`, `${ui.rupee(c.diff)} extra`];
  const why = c.diff < 0 ? ["மீதி அதிகமா குடுத்தோமா, டிராயர்ல இருந்து எடுத்தோமா பாருங்க", "Too much change given, or money taken out?"] : ["ஏதாவது பில் போட மறந்தோமா பாருங்க", "Was a sale not put on a bill?"];
  return `<div class="d-card d-done${c.diff ? " off" : ""}"><p class="sheet-q">${c.diff ? "" : "✓ "}${word[0]}<small>${word[1]}</small></p>
    ${c.diff ? `<p class="sheet-note">${why[0]}<small>${why[1]}</small></p>` : ""}
    <ul class="d-lines">${line("எண்ணினது", "Counted", money(c.counted))}${line("நாளைக்கு சில்லறைக்கு விடுங்க", "Leave as change for tomorrow", money(c.left), "big")}${line("எடுத்து பத்திரமா வைங்க", "Take out and keep safe", money(c.take), "big")}</ul>
    <button class="big-ok" data-day="done">முடிஞ்சது<small>Done</small></button>
    <button class="big-other" data-day="again">மறுபடி எண்ணுறேன்<small>Count again</small></button></div>`;
}

function sold({ items }) {
  if (!items.length) return "";
  const row = x => {
    const it = ITEMS.find(i => (i.id || i.name) === x.productId) || ITEMS.find(i => i.name === x.name), v = it && it.vars.find(y => y.id === x.variantId || y.label === x.label);
    return `<li>${(it && productImage((v && v.img) || it.img, "thumb", v && v.color)) || `<span class="thumb"></span>`}<span class="ti-name">${ui.esc((it && it.ta) || x.name)}${x.label ? ` · ${ui.esc(x.label)}` : ""}<small>${ui.esc(x.name)}</small></span><b class="d-qty">${x.qty}${x.unit ? ` ${UNIT[x.unit]}` : ""}</b><b class="ti-amt">${ui.rupee(x.amount)}</b></li>`;
  };
  return `<h2>என்ன வித்துச்சு<small>What sold</small></h2><ul class="d-sold">${items.slice(0, 5).map(row).join("")}</ul>` +
    (items.length > 5 ? `<details class="d-more"><summary>மத்த ${items.length - 5} பொருள்<small>${items.length - 5} more</small></summary><ul class="d-sold">${items.slice(5).map(row).join("")}</ul></details>` : "");
}
const buy = () => (ui.toBuyCount() ? `<button class="big-other" data-day="buy">வாங்க வேண்டியது: ${ui.toBuyCount()} பொருள்<small>${ui.toBuyCount()} things to buy</small></button>` : "");

// ---- The number keys, and back to the page
const ask = (ta, en, say, then) => { ui.openPad(`${ta}<small>${en}</small>`, then, "price", { zero: true, back: openDay }); ui.say(say); };
const askStart = then => ask("காலையில டிராயர்ல எவ்வளவு சில்லறை இருந்துச்சு?", "Change in the drawer this morning", "askChange", n => { keep({ start: n }); then(); });
const askOut = () => ask("இன்னைக்கு டிராயர்ல இருந்து எவ்வளவு எடுத்தீங்க?", "Money taken from the drawer today", "askTaken", n => { keep({ out: n }); openDay(); });
const askCount = () => ask("டிராயர்ல எவ்வளவு இருக்கு?", "How much is in the drawer?", "askCounted", n => finish(n));

function finish(counted) {
  const { sum, start, out, should } = now(), r = settle(counted, should, start);
  const { rec, undo } = saveClose({ total: sum.total, bills: sum.bills, cash: sum.cash, upi: sum.upi, credit: sum.credit, paidBack: sum.paidBack, start: start || 0, out, should, counted, ...r });
  data = { ...data, closes: [...data.closes, rec] }; // shown at once; the live copy follows
  again = false; ui.feedback();
  openDay();
  ui.say("dayClosed", r.diff, r.left);
  ui.action("நாள் கணக்கு முடிஞ்சது", () => { undo(); data = { ...data, closes: [...data.closes, { id: "undo", reversedId: rec.id }] }; }, openDay);
}
