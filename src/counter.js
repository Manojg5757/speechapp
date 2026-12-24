import "./counter.css";
import qrcode from "qrcode-generator";
import { parse, matchCustomer, ASK } from "./nlu/parse.js";
import { addLines, lineOf, loadBill, saveBill, setQty, totalOf } from "./bill.js";
import { closeBill, voidBill, ledgerEntry, reverseLedger, newCustomer, logMiss, watchCustomers, watchShop } from "./shop.js";
import { line, sayLabel, speak, hasTamilVoice } from "./speak.js";
import { productImage } from "./icons.js";
import { sameItem } from "./search.js";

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
// pending = waiting for her to tap a size; the tray shrinks so the sizes are visible
const setPending = p => { pending = p; document.body.classList.toggle("choosing", !!p); };
let customers = [], shop = {}, hooks = {}, namePurpose = null;
const inBill = () => bill.items.length > 0;

export function initCounter(h) {
  hooks = h;
  $("trayItems").addEventListener("click", e => {
    const b = e.target.closest("[data-step]"); if (!b) return;
    const x = bill.items.find(i => i.variantId === b.dataset.id); if (!x) return;
    setItems(setQty(bill.items, x.variantId, x.qty + +b.dataset.step));
    feedback();
  });
  $("trayClear").onclick = () => {
    const before = bill.items;
    setItems([]);
    action("பில் அழிச்சாச்சு · Bill cleared", () => setItems(before));
  };
  $("trayDone").onclick = () => closeBillFlow();
  document.querySelectorAll("[data-pay]").forEach(b => (b.onclick = () => finish(b.dataset.pay)));
  $("upiPaid").onclick = () => completeSale("upi");
  $("sheetBack").onclick = () => closeSheet();
  $("sheet").addEventListener("click", e => { if (e.target === $("sheet")) closeSheet(); });
  $("undoBtn").onclick = () => undo();
  $("nameInput").addEventListener("input", () => renderNames($("nameInput").value));
  $("nameInput").addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); pickTypedName(); } });
  $("nameMic").onclick = () => hooks.listen && hooks.listen();
  $("nameChips").addEventListener("click", e => {
    const b = e.target.closest("[data-cid]"); if (!b) return;
    const c = customers.find(x => x.id === b.dataset.cid); if (c) chosen(c);
  });
  $("nameOk").onclick = () => { const n = $("nameInput").value.trim(); if (n) chosen(addCustomer(n)); };
  renderTray();
}

// Start live lists once signed in (customers with balances, shop settings for UPI)
export function startCounter() {
  watchCustomers(cs => { customers = cs; if (!$("namePanel").hidden) renderNames($("nameInput").value); });
  watchShop(s => (shop = s || {}));
}

// ---- Voice. Returns null when handled here, or { text } for the finder to show.
export function handleVoice(alts, src = "voice") {
  setPending(null); // a new request ends any "which size?" question
  const r = parse(alts, { inBill: inBill(), awaiting, customers });
  if (r.score < ASK && r.intent !== "find") {
    if (awaiting === "name" && alts[0]) { $("nameInput").value = alts[0]; renderNames(alts[0]); return null; }
    logMiss(alts[0], alts, src);
    say("notUnderstood");
    return { text: alts[0] || "", miss: true };
  }
  switch (r.intent) {
    case "undo": undo(); return null;
    case "addToBill": addItems(r.items); return null;
    case "closeBill": r.payMode ? finish(r.payMode) : closeBillFlow(); return null;
    case "payMode": finish(r.payMode); return null;
    case "name": r.customer ? chosen(r.customer) : askNew(r.name); return null;
    case "credit": case "payment":
      if (r.customer) ledger(r.intent, r.customer, r.amount);
      else { namePurpose = { kind: r.intent, amount: r.amount }; askNew(r.name); }
      return null;
    case "balance": say("balance", nameOf(r.customer), Math.round(r.customer.balance || 0)); return null;
    case "creditOrPayment": openChoice(r.customer, r.amount); return null;
    default: return { text: r.text };
  }
}

// Picture card buttons (the tap fallback)
export function addFromCard(it, vi) {
  if (it.multi && vi == null) { setPending({ it, qty: 1 }); say("whichSize", nameOf(it)); return; }
  addItems([{ it, vi, qty: 1, s: 100 }]);
}
// A size chip was tapped: if we were waiting for a size, add it
export function pickVariant(it, vi) {
  if (!pending || !sameItem(pending.it, it)) return false;
  const qty = pending.qty; setPending(null);
  addItems([{ it, vi, qty, s: 100 }]);
  return true;
}

// ---- Bill
function setItems(items) { bill = { items }; saveBill(bill); renderTray(); }

function addItems(items) {
  const ready = items.filter(x => x.it && (x.vi != null || !x.it.multi) && x.s >= 60);
  const unsure = items.find(x => x.it && !ready.includes(x));
  if (ready.length) {
    const lines = ready.map(x => lineOf(x.it, x.vi, x.qty));
    setItems(addLines(bill.items, lines));
    const what = lines.map(describe).join(", ");
    feedback();
    if (!unsure) say("added", what, totalOf(bill.items));
    action(`சேர்த்தது · Added ${lines.map(l => `${l.qty}× ${l.name} ${l.label}`).join(", ")}`, () => {
      let cur = bill.items;
      for (const l of lines) { const x = cur.find(i => i.variantId === l.variantId); if (x) cur = setQty(cur, l.variantId, x.qty - l.qty); }
      setItems(cur);
    });
  }
  if (unsure) {
    // size not said, or not sure which product: show its card with sizes to tap
    setPending({ it: unsure.it, qty: unsure.qty });
    hooks.showProduct && hooks.showProduct(unsure.q || unsure.it.name);
    say("whichSize", nameOf(unsure.it));
  } else if (!ready.length) say("notUnderstood");
}

const nameOf = x => (lang() === "ta" ? x.nameTa || x.ta || x.name : x.name);
function describe(l) {
  const ta = lang() === "ta";
  return `${l.qty} ${ta ? l.ta || l.name : l.name} ${l.label ? sayLabel(l.label, l.vta, lang()) : ""}`.trim();
}

function renderTray() {
  const items = bill.items, total = totalOf(items);
  $("tray").hidden = !items.length;
  document.body.classList.toggle("has-bill", items.length > 0);
  $("trayItems").innerHTML = items.map(x => `<li>
    ${productImage(x.img, "thumb", x.color) || `<span class="thumb"></span>`}
    <span class="ti-name">${esc(x.ta || x.name)}${x.label ? ` · ${esc(x.label)}` : ""}<small>${esc(x.name)} · ${rupee(x.unitPrice)}</small></span>
    <span class="ti-qty"><button data-step="-1" data-id="${esc(x.variantId)}" aria-label="One less">−</button><b>${x.qty}</b><button data-step="1" data-id="${esc(x.variantId)}" aria-label="One more">+</button></span>
    <span class="ti-amt">${rupee(x.amount)}</span></li>`).join("");
  $("trayTotal").textContent = rupee(total);
  $("trayItems").scrollTop = 1e6;
}

// ---- Closing: cash / UPI / credit
function closeBillFlow() {
  if (!inBill()) { say("emptyBill"); return; }
  const total = totalOf(bill.items);
  openSheet("payPanel");
  $("payTotal").textContent = rupee(total);
  awaiting = "payMode";
  say("askPay", total);
}

function finish(mode) {
  if (!inBill()) { say("emptyBill"); return; }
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
    $("upiNote").textContent = "ஸ்கேன் செய்ய சொல்லுங்கள் · Ask them to scan";
  } else {
    $("qr").innerHTML = "";
    $("upiNote").textContent = "கடை QR அட்டையை காட்டுங்கள் · Show the shop's QR card";
  }
  speak(lang() === "ta" ? `${total} ரூபாய் யூபிஐ. பணம் வந்ததும் அழுத்துங்க.` : `${total} rupees by UPI. Tap when it's paid.`, lang() === "ta");
}

function completeSale(mode, customer) {
  const items = bill.items, total = totalOf(items);
  if (!items.length) return;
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
  $("nameOkText").textContent = q ? `புது பெயர்: ${q} · New name` : "";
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
  $("sheet").hidden = false;
  for (const p of ["payPanel", "upiPanel", "namePanel", "choicePanel"]) $(p).hidden = p !== id;
}
function closeSheet() { $("sheet").hidden = true; awaiting = null; namePurpose = null; }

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
