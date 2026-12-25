import { listText, sortList, toSend, waLink } from "./buylist.js";
import { changeOrders } from "./shop.js";
import { ITEMS } from "./search.js";
import { productImage } from "./icons.js";

/*
  The buying list: say what ran out, and one button sends it to the wholesaler on WhatsApp.
  The owner sees the same list in admin.html, under "Things to buy".
*/
const $ = id => document.getElementById(id);
const UNIT = { kg: "கிலோ", m: "மீட்டர்", ft: "அடி" };
let ui, rows = [];

export function initBuy(helpers) {
  ui = helpers;
  $("buyList").addEventListener("click", e => {
    const b = e.target.closest("[data-buy]"); if (!b) return;
    const r = rows.find(x => x.id === b.dataset.id); if (!r) return;
    if (b.dataset.buy === "qty") {
      ui.openPad(`${ui.esc(nameTa(r))}<br>எவ்வளவு வாங்கணும்?<small>How many to buy?</small>`, n => { changeOrders([r.id], { qty: n, sentAt: n === r.qty ? r.sentAt || 0 : 0 }); /* a new number has to be sent again */ ui.feedback(); openBuy(); }, "price", { back: openBuy });
      ui.say("howManyBuy", ui.ta() ? nameTa(r) : `${r.name} ${r.label || ""}`);
    } else { ui.feedback(); ui.action(`வாங்கியாச்சு: ${nameTa(r)}`, changeOrders([r.id], { done: true }), openBuy); }
  });
  $("buySend").onclick = send;
  $("buyMic").onclick = () => ui.listen();
  $("buyInput").addEventListener("keydown", e => {
    if (e.key !== "Enter" || !e.target.value.trim()) return;
    e.preventDefault(); const t = e.target.value; e.target.value = ""; e.target.blur(); ui.heard([t]);
  });
}
export const setOrders = list => { rows = sortList(list); $("jobsCount").textContent = rows.length || ""; $("jobsCount").hidden = !rows.length; if (!$("buyPanel").hidden) draw(); };
export const toBuyCount = () => rows.length;
export function openBuy(aloud = false) {
  ui.openSheet("buyPanel"); ui.wait("buy"); draw();
  if (aloud === true) ui.say("buyList", rows.length);
}

const itemOf = r => ITEMS.find(i => (i.id || i.name) === (r.productId || r.id));
function nameTa(r) { const it = itemOf(r); return `${(it && it.ta) || r.name}${r.label ? " " + r.label : ""}`; }
const sentOn = t => new Date(t).toLocaleDateString("en-IN", { day: "numeric", month: "short" });

function draw() {
  $("buyList").innerHTML = rows.map(r => {
    const it = itemOf(r), v = it && it.vars.find(x => x.id === r.id);
    return `<li>${(it && productImage((v && v.img) || it.img, "thumb", v && v.color)) || `<span class="thumb letter" aria-hidden="true">${ui.esc([...r.name][0] || "")}</span>`}
      <span class="ti-name">${ui.esc(nameTa(r))}<small>${ui.esc(r.name)}${r.sentAt ? `<b class="b-sent">✓ அனுப்பியாச்சு · Sent ${ui.esc(sentOn(r.sentAt))}</b>` : ""}</small></span>
      <button class="b-qty${r.qty > 0 ? "" : " ask"}" data-buy="qty" data-id="${ui.esc(r.id)}">${r.qty > 0 ? `${r.qty}${r.unit ? " " + (UNIT[r.unit] || "") : ""} ✎<small>How many</small>` : `எவ்வளவு?<small>How many?</small>`}</button>
      <button class="b-got" data-buy="got" data-id="${ui.esc(r.id)}">✓ வாங்கியாச்சு<small>Bought</small></button></li>`;
  }).join("") || `<li class="b-none">பட்டியல் காலி. தீர்ந்து போன பொருளை சொல்லுங்க: “டேப் 5”<small>The list is empty. Say what ran out, like “tape 5”</small></li>`;
  const go = toSend(rows), fresh = go.some(r => !r.sentAt);
  $("buySend").hidden = !rows.length;
  $("buySend").classList.toggle("sent", !fresh);
  $("buySendText").innerHTML = fresh ? `WhatsApp அனுப்பு<small>Send ${go.length} item${go.length > 1 ? "s" : ""}</small>` : `மறுபடி அனுப்பு<small>Send all again</small>`;
}

function send() {
  const go = toSend(rows), shop = ui.shop(); if (!go.length) return;
  window.open(waLink(shop.buyPhone, listText(go, shop.shopName || "", Date.now())), "_blank", "noopener");
  ui.action("WhatsApp-க்கு போயாச்சு", changeOrders(go.map(r => r.id), { sentAt: Date.now() }), openBuy);
}
