import "./counter.css";
import qrcode from "qrcode-generator";
import { parse, matchCustomer, ASK } from "./nlu/parse.js";
import { addLines, lineOf, loadBill, saveBill, setPrice, setQty, stepFor, totalOf, unpriced } from "./bill.js";
import { closeBill, voidBill, ledgerEntry, reverseLedger, newCustomer, logAsked, logMiss, ranOut, stockCame, watchCustomers, watchOrders, watchShop } from "./shop.js";
import { line, sayAmount, sayLabel, speak, hasTamilVoice } from "./speak.js";
import { productImage } from "./icons.js";
import { keyOf, sameItem, sizeIn } from "./search.js";
import { countAsked, nameOnly } from "./learn.js";
import { addPage, syncPages } from "./pages.js";

/*
  The counter: voice → bill, payment, credit book, Undo.
  Rules (PLAN.md §3): act and read it back, Undo for 8 s instead of "are you sure?",
  always answer out loud, at most a few big buttons when unsure, never an error message.
*/
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const rupee = n => "₹" + Math.round(n).toLocaleString("en-IN");
const lang = () => (hasTamilVoice() ? "ta" : "en");
const say = (key, ...args) => { const l = lang(); speak(line(l, key, ...args), l === "ta"); };
const modeWord = m => line(lang(), "modes")[m];

let bill = loadBill(), awaiting = null, pending = null, last = null, undoTimer = null;
const typedPrices = new Map(); // prices given at the counter today, for things with none in the list
const UNIT = { kg: "கிலோ", m: "மீட்டர்", ft: "அடி" };
// pending = waiting for her to tap a size; the tray shrinks so the sizes are visible
const setPending = p => { pending = p; document.body.classList.toggle("choosing", !!p); if (p) openBill(false); };
// The bill is one line above the mic; tapping it opens the whole list as a page
const billOpen = () => document.body.classList.contains("bill-open");
const openBill = on => { document.body.classList.toggle("bill-open", on); syncPages(); };
let customers = [], shop = {}, hooks = {}, namePurpose = null;
const inBill = () => bill.items.length > 0;

export function initCounter(h) {
  hooks = h;
  $("trayItems").addEventListener("click", e => {
    const pr = e.target.closest("[data-price]");
    if (pr) { askPrice(bill.items.find(i => i.variantId === pr.dataset.price)); return; }
    const b = e.target.closest("[data-step]"); if (!b) return;
    const x = bill.items.find(i => i.variantId === b.dataset.id); if (!x) return;
    setItems(setQty(bill.items, x.variantId, x.qty + +b.dataset.step * stepFor(x)));
    feedback();
  });
  $("trayClear").onclick = () => {
    const before = bill.items;
    setItems([]);
    action("பில் அழிச்சாச்சு", () => setItems(before));
  };
  $("trayOpen").onclick = () => openBill(!billOpen());
  $("trayBack").onclick = () => openBill(false);
  $("trayDone").onclick = () => closeBillFlow();
  document.querySelectorAll("[data-pay]").forEach(b => (b.onclick = () => finish(b.dataset.pay)));
  $("upiPaid").onclick = () => completeSale("upi");
  $("sheetBack").onclick = () => closeSheet();
  $("undoBtn").onclick = () => undo();
  $("nameInput").addEventListener("input", () => renderNames($("nameInput").value));
  $("nameInput").addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); pickTypedName(); } });
  $("nameMic").onclick = () => hooks.listen && hooks.listen();
  $("nameChips").addEventListener("click", e => {
    const b = e.target.closest("[data-cid]"); if (!b) return;
    const c = customers.find(x => x.id === b.dataset.cid); if (c) chosen(c);
  });
  $("padKeys").addEventListener("click", e => {
    const k = e.target.closest("[data-k]"); if (!k) return;
    const d = k.dataset.k;
    if (d === "ok") { padDone(+$("padShow").dataset.n); return; }
    const n = $("padShow").dataset.n || "";
    showPad(d === "del" ? n.slice(0, -1) : (n + d).replace(/^0+(?=\d)/, "").slice(0, 6));
  });
  $("padMic").onclick = () => hooks.listen && hooks.listen();
  $("nameOk").onclick = () => { const n = $("nameInput").value.trim(); if (n) chosen(addCustomer(n)); };
  addPage(billOpen, () => openBill(false));
  addPage(() => !$("sheet").hidden, closeSheet);
  renderTray();
}

// Start live lists once signed in (customers with balances, shop settings for UPI)
export function startCounter() {
  watchCustomers(cs => { customers = cs; if (!$("namePanel").hidden) renderNames($("nameInput").value); });
  watchShop(s => (shop = s || {}));
  watchOrders();
}

// ---- Voice. Returns null when handled here, or { text } for the finder to show.
export function handleVoice(alts, src = "voice") {
  if (pending) { // "which size?" answered by voice: "முக்கால்"
    const it = pending.it, vi = alts.map(a => sizeIn(a, it)).find(x => x != null);
    if (vi != null) { hooks.showItem && hooks.showItem(it, vi); pickVariant(it, vi); return { done: true }; }
  }
  setPending(null); // a new request ends any "which size?" question
  const r = parse(alts, { inBill: inBill(), awaiting, customers });
  countWanted(r);
  const unlisted = (r.intent === "find" || r.intent === "none") && r.items && r.items.length && !r.items.some(x => x.it && x.safe) && r.items.some(x => nameOnly(x.q)); // "45" alone is not a product
  if (unlisted && awaiting !== "name") return notInList(r.items, r.text, alts, src);
  if (r.score < ASK && r.intent !== "find" && r.intent !== "addToBill") {
    if (awaiting === "name" && alts[0]) { $("nameInput").value = alts[0]; renderNames(alts[0]); return null; }
    logMiss(alts[0], alts, src);
    say("notUnderstood");
    return { text: alts[0] || "", miss: true };
  }
  switch (r.intent) {
    case "undo": undo(); return null;
    case "price": padDone(r.price); return null;
    case "outOfStock": stockOut(r.items); return null;
    case "arrival": arrived(r.items); return null;
    case "addToBill": {
      const ok = r.items.filter(x => x.it && x.safe), no = r.items.filter(x => !ok.includes(x));
      if (!ok.length) return notInList(no, r.text, alts, src);
      no.forEach(x => logAsked({ text: x.q, words: nameOnly(x.q) || x.q, want: x.want }, [], src));
      addItems(ok, no.map(x => x.q)); return null;
    }
    case "closeBill": r.payMode ? finish(r.payMode) : closeBillFlow(); return null;
    case "payMode": finish(r.payMode); return null;
    case "name": r.customer ? chosen(r.customer) : askNew(r.name); return null;
    case "credit": case "payment":
      if (r.customer) ledger(r.intent, r.customer, r.amount);
      else { namePurpose = { kind: r.intent, amount: r.amount }; askNew(r.name); }
      return null;
    case "balance": say("balance", nameOf(r.customer), Math.round(r.customer.balance || 0)); return null;
    case "creditOrPayment": openChoice(r.customer, r.amount); return null;
    default: {
      const x = r.items[0];
      if (x.missing) logAsked({ text: r.text, words: x.it.name, size: x.missing, want: x.want, productId: x.it.id, name: x.it.name }, alts, src);
      return { text: r.text, noted: !!x.missing };
    }
  }
}

// Not one of our products: say so, note it for the owner, and let her point at it if we do have it
function notInList(items, text, alts, src) {
  items.forEach(x => logAsked({ text: x.q || text, words: nameOnly(x.q) || x.q || text, want: x.want }, alts, src));
  const q = nameOnly(text) || text;
  say("notInList", q);
  return { text, unlisted: true, phrase: nameOnly(text) };
}
// Every request teaches what people want of an item: which size, what quality, words we don't know yet
function countWanted(r) {
  if (!["find", "addToBill"].includes(r.intent)) return;
  for (const x of r.items) if (x.it && x.safe) countAsked(keyOf(x.it), [
    x.vi != null && x.it.multi ? "have:" + x.it.vars[x.vi].label : x.missing ? "miss:" + x.missing : "",
    ...(x.want || []).map(w => "want:" + w), ...(x.extra || []).map(w => "word:" + w)]);
}

// Picture card buttons (the tap fallback)
export function addFromCard(it, vi) {
  if (it.multi && vi == null) { setPending({ it, qty: 1 }); say("whichSize", nameOf(it)); return; }
  addItems([{ it, vi, qty: 1, s: 100, safe: true }]);
}
// A size chip was tapped: if we were waiting for a size, add it
export function pickVariant(it, vi) {
  if (!pending || !sameItem(pending.it, it)) return false;
  const p = pending; setPending(null);
  if (p.then) p.then(vi);
  else addItems([{ it, vi, qty: p.qty, loose: p.loose, s: 100, safe: true }]);
  return true;
}

// ---- Bill
function setItems(items) { bill = { items }; saveBill(bill); renderTray(); }

function addItems(items, unknown = []) {
  // a word we don't know ("wire brush" is not a wire): show the card, don't put it on the bill
  const ready = items.filter(x => x.it && (x.vi != null || !x.it.multi) && x.s >= 60 && (x.s >= 85 || !(x.extra || []).length));
  const unsure = items.find(x => x.it && !ready.includes(x));
  if (ready.length) {
    const lines = ready.map(x => lineOf(x.it, x.vi, x.qty, { loose: x.loose, last: id => typedPrices.get(id) }));
    setItems(addLines(bill.items, lines));
    const what = lines.map(describe).join(", ");
    feedback();
    const free = unpriced(bill.items);
    if (!unsure && free) askPrice(free);
    else if (!unsure) {
      const l = lang(), no = unknown.length ? " " + line(l, "notInList", unknown.join(", ")) : "";
      speak(line(l, "added", what, totalOf(bill.items)) + no, l === "ta");
    }
    action(`✓ சேர்த்தாச்சு: ${lines.map(l => `${l.qty}${l.unit ? " " + UNIT[l.unit] : ""} ${l.ta || l.name} ${l.label}`).join(", ")}`, () => {
      let cur = bill.items;
      for (const l of lines) { const x = cur.find(i => i.variantId === l.variantId); if (x) cur = setQty(cur, l.variantId, x.qty - l.qty); }
      setItems(cur);
    });
  }
  if (unsure) {
    // size not said, or not sure which product: show its card with sizes to tap
    if (unsure.it.multi && unsure.vi == null) {
      setPending({ it: unsure.it, qty: unsure.qty, loose: unsure.loose });
      hooks.showItem && hooks.showItem(unsure.it, null, unsure.missing);
      say("whichSize", nameOf(unsure.it));
    } else { hooks.showItem && hooks.showItem(unsure.it, unsure.vi); say("whichOne"); }
  } else if (!ready.length) say("notUnderstood");
}

// ---- Prices: something without one is asked for once, then remembered as "last sold at"
let padThen = null;
function openPad(q, then, purpose) {
  openSheet("padPanel");
  awaiting = purpose; padThen = then;
  $("padQ").innerHTML = q; $("padUnit").textContent = purpose === "price" ? "₹" : "";
  showPad("");
}
function showPad(n) { $("padShow").dataset.n = n; $("padShow").textContent = n || "0"; }
function padDone(n) {
  const f = padThen; if (!f || !(n > 0)) return;
  closeSheet(); f(n);
}
function askPrice(l, then) {
  if (!l) return;
  const per = l.unit ? ` · 1 ${UNIT[l.unit]}` : "";
  openPad(`${esc(l.ta || l.name)} ${esc(l.label)}${per}<br>விலை எவ்வளவு?<small>What is the price?</small>`, n => {
    typedPrices.set(l.variantId, n);
    setItems(setPrice(bill.items, l.variantId, n));
    feedback();
    const next = unpriced(bill.items);
    if (next) askPrice(next, then);
    else if (then) then();
    else say("added", describe({ ...l }), totalOf(bill.items));
  }, "price");
  say("needPrice", describe({ ...l, qty: "" }));
}
// A bill never closes with a ₹0 line: ask for that price first, then go on
const priced = then => { const l = unpriced(bill.items); if (l) { askPrice(l, then); return false; } return true; };

// ---- Stock said out loud
const rowOf = (it, vi, qty) => { const v = vi != null ? it.vars[vi] : it.multi ? null : it.vars[0]; return { id: (v && v.id) || keyOf(it), productId: keyOf(it), name: it.name, label: v ? v.label : "", qty }; };
const whatOf = (it, vi, qty) => describe({ qty: qty || "", ta: it.ta, name: it.name, label: vi != null ? it.vars[vi].label : "", vta: vi != null ? it.vars[vi].ta : "" });
function stockOut(items) {
  const back = ranOut(items.map(x => rowOf(x.it, x.vi)));
  const what = items.map(x => whatOf(x.it, x.vi)).join(", ");
  feedback(); say("ranOut", what);
  action(`வாங்கணும்: ${what}`, back);
}
function arrived(items, done = []) {
  const [x, ...rest] = items;
  if (!x) {
    const back = stockCame(done.map(d => rowOf(d.it, d.vi, d.qty))), what = done.map(d => whatOf(d.it, d.vi, d.qty)).join(", ");
    feedback(); say("came", what); action(`வந்துச்சு: ${what}`, back); return;
  }
  const next = y => arrived([y, ...rest], done);
  if (!x.saidQty) { openPad(`${esc(x.it.ta || x.it.name)}<br>எவ்வளவு வந்துச்சு?<small>How many came?</small>`, n => next({ ...x, qty: n, saidQty: true }), "price"); say("howMany", nameOf(x.it)); return; }
  if (x.it.multi && x.vi == null) {
    setPending({ it: x.it, then: vi => next({ ...x, vi }) });
    hooks.showItem && hooks.showItem(x.it, null); say("whichSize", nameOf(x.it)); return;
  }
  arrived(rest, [...done, x]);
}

const nameOf = x => (lang() === "ta" ? x.nameTa || x.ta || x.name : x.name);
function describe(l) {
  const ta = lang() === "ta";
  return `${sayAmount(l.qty, l.qty && l.unit, lang())} ${ta ? l.ta || l.name : l.name} ${l.label ? sayLabel(l.label, l.vta, lang()) : ""}`.trim();
}

function renderTray() {
  const items = bill.items, total = totalOf(items);
  $("tray").hidden = !items.length;
  document.body.classList.toggle("has-bill", items.length > 0);
  if (!items.length && billOpen()) openBill(false);
  $("trayCount").innerHTML = `பில்: ${items.length} பொருள்<small>See the bill</small>`;
  $("trayItems").innerHTML = items.map(x => `<li>
    ${productImage(x.img, "thumb", x.color) || `<span class="thumb"></span>`}
    <span class="ti-name">${esc(x.ta || x.name)}${x.label ? ` · ${esc(x.label)}` : ""}<small>${esc(x.name)}</small></span>
    <b class="ti-amt">${rupee(x.amount)}</b>
    <span class="ti-rate">${x.unitPrice > 0 && !x.noPrice ? rupee(x.unitPrice) : `<button class="ti-price" data-price="${esc(x.variantId)}">${x.unitPrice > 0 ? rupee(x.unitPrice) + " ✎" : "விலை?<small>Price?</small>"}</button>`}${x.unit ? ` / ${UNIT[x.unit]}` : ""}</span>
    <span class="ti-qty"><button data-step="-1" data-id="${esc(x.variantId)}" aria-label="One less">−</button><b>${x.qty}${x.unit ? `<small>${UNIT[x.unit]}</small>` : ""}</b><button data-step="1" data-id="${esc(x.variantId)}" aria-label="One more">+</button></span></li>`).join("");
  $("trayTotal").textContent = rupee(total);
  $("trayItems").scrollTop = 1e6;
}

// ---- Closing: cash / UPI / credit
function closeBillFlow() {
  if (!inBill()) { say("emptyBill"); return; }
  if (!priced(closeBillFlow)) return;
  const total = totalOf(bill.items);
  openSheet("payPanel");
  $("payTotal").textContent = rupee(total);
  awaiting = "payMode";
  say("askPay", total);
}

function finish(mode) {
  if (!inBill()) { say("emptyBill"); return; }
  if (!priced(() => finish(mode))) return;
  if (mode === "cash") return completeSale("cash");
  if (mode === "credit") { namePurpose = { kind: "sale" }; openName(""); say("askName"); return; }
  // UPI: a QR code made on the phone (no internet needed) when the owner has set the UPI ID
  const total = totalOf(bill.items);
  openSheet("upiPanel");
  awaiting = null;
  $("upiTotal").textContent = rupee(total);
  if (shop.upiId) {
    const url = `upi://pay?pa=${encodeURIComponent(shop.upiId)}&pn=${encodeURIComponent(shop.upiName || shop.shopName || "Shop")}&am=${total}&cu=INR`;
    const q = qrcode(0, "M"); q.addData(url); q.make();
    $("qr").innerHTML = `<img alt="UPI QR" src="${q.createDataURL(8, 2)}">`;
    $("upiNote").textContent = "இதை ஸ்கேன் பண்ண சொல்லுங்க · Ask them to scan this";
  } else {
    $("qr").innerHTML = "";
    $("upiNote").textContent = "கடை QR அட்டையை காட்டுங்க · Show the shop's QR card";
  }
  speak(lang() === "ta" ? `${total} ரூபாய் யூபிஐ. பணம் வந்ததும் அழுத்துங்க.` : `${total} rupees by UPI. Tap when it's paid.`, lang() === "ta");
}

function completeSale(mode, customer) {
  const items = bill.items, total = totalOf(items);
  if (!items.length || !priced(() => completeSale(mode, customer))) return;
  const sale = closeBill(items, mode, customer);
  setItems([]);
  closeSheet();
  feedback();
  if (mode === "credit") {
    const bal = Math.round((customer.balance || 0) + total);
    bumpLocal(customer, total);
    say("credit", nameOf(customer), total, bal);
  } else say("billDone", total, modeWord(mode));
  action(`பில் ${rupee(total)} ${modeWord(mode)}${customer ? " · " + customer.name : ""}`, () => {
    voidBill(sale);
    if (customer) bumpLocal(customer, -total);
    setItems(addLines(bill.items, items)); // back in the tray, to close it the right way
  });
}

// ---- Credit book
function ledger(kind, c, amount) {
  const e = ledgerEntry(c, kind, amount);
  const bal = Math.round((c.balance || 0) + e.delta);
  bumpLocal(c, e.delta);
  closeSheet();
  feedback();
  say(kind, nameOf(c), amount, bal);
  action(`${c.name}: ${kind === "credit" ? "கடன்" : "வரவு"} ${rupee(amount)}`, () => { reverseLedger(e); bumpLocal(c, -e.delta); });
}
// Without Firebase (local dev) nothing updates the list, so keep it right here
function bumpLocal(c, delta) { if (c.id.startsWith("local-")) c.balance = (c.balance || 0) + delta; }

function addCustomer(name) {
  const c = newCustomer(name);
  customers = [...customers, c];
  return c;
}

function chosen(c) {
  const p = namePurpose; namePurpose = null; awaiting = null;
  if (!p || p.kind === "sale") completeSale("credit", c);
  else ledger(p.kind, c, p.amount);
}

function openName(prefill) {
  openSheet("namePanel");
  awaiting = "name";
  $("nameInput").value = prefill || "";
  renderNames(prefill || "");
}
function askNew(name) {
  if (!name) return;
  if (!namePurpose) namePurpose = { kind: "sale" };
  openName(name);
  say("newName", name);
}
function pickTypedName() {
  const n = $("nameInput").value.trim(); if (!n) return;
  const m = matchCustomer(n, customers);
  if (m && m.s >= 0.9) chosen(m.c); else { $("nameOk").hidden = false; }
}
function renderNames(q) {
  q = (q || "").trim();
  const list = q
    ? customers.map(c => ({ c, m: matchCustomer(q, [c]) })).filter(x => x.m || x.c.name.toLowerCase().includes(q.toLowerCase())).map(x => x.c)
    : [...customers].sort((a, b) => (b.lastAt || 0) - (a.lastAt || 0));
  $("nameChips").innerHTML = list.slice(0, 8).map(c =>
    `<button data-cid="${esc(c.id)}">${esc(c.nameTa || c.name)}<small>${c.nameTa && c.nameTa !== c.name ? esc(c.name) + " · " : ""}பாக்கி ${rupee(c.balance || 0)}</small></button>`).join("");
  const exact = q && list.some(c => [c.name, c.nameTa].filter(Boolean).some(n => n.toLowerCase() === q.toLowerCase()));
  $("nameOk").hidden = !q || exact;
  $("nameOkText").textContent = q ? `${q} (புது பெயர் · New name)` : "";
}

function openChoice(c, amount) {
  openSheet("choicePanel");
  awaiting = null;
  $("choiceQ").textContent = `${c.nameTa || c.name} · ${rupee(amount)}`;
  $("choiceCredit").onclick = () => ledger("credit", c, amount);
  $("choicePayment").onclick = () => ledger("payment", c, amount);
  say("creditOrPayment", nameOf(c), amount);
}

// ---- Sheets
function openSheet(id) {
  $("sheet").hidden = false; document.body.classList.add("sheet-open"); openBill(false);
  for (const p of ["payPanel", "upiPanel", "namePanel", "choicePanel", "padPanel"]) $(p).hidden = p !== id;
}
function closeSheet() { $("sheet").hidden = true; document.body.classList.remove("sheet-open"); syncPages(); awaiting = null; namePurpose = null; padThen = null; }

// ---- Undo: one tap (or "தப்பு") takes back the last action
export function action(label, undoFn) {
  last = { label, undo: undoFn };
  $("undoText").textContent = label;
  $("undoBar").hidden = false;
  clearTimeout(undoTimer);
  undoTimer = setTimeout(() => ($("undoBar").hidden = true), 8000);
}
function undo() {
  $("undoBar").hidden = true;
  if (!last) { say("nothingToUndo"); return; }
  const l = last; last = null;
  l.undo();
  closeSheet();
  say("undone");
}

// ---- Feedback: a short buzz and a beep, so she knows it worked without looking
export function feedback() { try { navigator.vibrate && navigator.vibrate(60); } catch (e) {} }
let actx = null;
export function beep() {
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    const o = actx.createOscillator(), g = actx.createGain();
    o.frequency.value = 880; g.gain.value = 0.08;
    o.connect(g).connect(actx.destination);
    o.start(); o.stop(actx.currentTime + 0.12);
  } catch (e) {}
  try { navigator.vibrate && navigator.vibrate(30); } catch (e) {}
}
export const counterState = () => ({ inBill: inBill(), awaiting, pending: !!pending });
export const billIds = () => new Set(bill.items.map(x => x.variantId));
