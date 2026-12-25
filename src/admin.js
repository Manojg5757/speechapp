import "./admin.css";
import { arrayRemove, arrayUnion, collection, deleteDoc, doc, documentId, getDocs, limit, onSnapshot, orderBy, query, runTransaction, serverTimestamp, setDoc, updateDoc, where, writeBatch } from "firebase/firestore";
import { auth, db, hasFirebase, onUser, signIn, signOut, getShop, catchErrors } from "./db.js";
import { sheetToProducts } from "./sheet.js";
import { toDoc, docsToCSV, importPlan, confirmPrice, keepConfirmed, keepPictures, addPictures, pricesToConfirm } from "./productDocs.js";
import { groupAsked, weekOf } from "./asked.js";
import { LOOKS } from "./vision/match.js";
import { amountText, sortList } from "./buylist.js";
import { closings, dayKey } from "./day.js";
import { TRADES, monthOf, partnerTotals } from "./partners.js";
import { WANT_LABEL } from "./nlu/quality.js";
import { PRODUCTS } from "./products.js";
import { phoneCode } from "./phone.js";

catchErrors();
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const say = (msg, bad) => { $("status").textContent = msg; $("status").classList.toggle("bad", !!bad); };

// The number on a line: yellow when it waits for the owner
const count = (id, n, waits) => { $(id).textContent = n || ""; $(id).classList.toggle("wait", !!(n && waits)); };
const none = text => `<li class="none">${text}</li>`;

let current = [], pending = null;

if (!hasFirebase) {
  $("gateMsg").textContent = "No Firebase config. Copy .env.example to .env and fill it in.";
  $("in").hidden = true;
} else {
  $("in").onsubmit = async e => {
    e.preventDefault();
    const err = await signIn($("email").value, $("pass").value);
    $("gateMsg").textContent = err === "wrong" ? "Wrong email or password." : err === "offline" ? "No internet." : err === "wait" ? "Too many tries, wait a few minutes." : "";
    if (!err) $("pass").value = "";
  };
  $("out").onclick = () => signOut();
  $("setup").onsubmit = async e => {
    e.preventDefault();
    const u = auth.currentUser, other = $("momEmail").value.trim().toLowerCase();
    const emails = [...new Set([u.email.toLowerCase(), ...(other ? [other] : [])])];
    $("setupMsg").textContent = "Saving…";
    try {
      await setDoc(doc(db, "settings", "shop"), {
        shopName: $("shopName").value.trim() || "Kadai", adminEmail: u.email.toLowerCase(),
        allowedEmails: emails, createdAt: serverTimestamp(),
      });
      location.reload();
    } catch (err) {
      // The rules are already published, so only the Firebase console can create it now
      $("setupMsg").innerHTML = err.code === "permission-denied"
        ? "The security rules are already published, so this has to be done in the Firebase console (Firestore → Data → settings/shop). See SETUP.md."
        : "Failed: " + esc(err.code || err.message);
    }
  };
  onUser(async u => {
    $("who").textContent = u ? u.email : "";
    $("out").hidden = !u; $("in").hidden = !!u;
    if (!u) { $("setup").hidden = true; $("gate").hidden = false; $("app").hidden = true; $("toApp").hidden = true; $("gateMsg").textContent = "Sign in with your owner email and password."; return; }
    const shop = await getShop();
    $("setup").hidden = true;
    if (!shop) {
      // First time: settings/shop doesn't exist yet. Offer to create it with this email as admin.
      $("gate").hidden = false; $("app").hidden = true;
      $("gateMsg").innerHTML = `First-time setup: no shop settings yet. Create them with <b>${esc(u.email)}</b> as the admin.`;
      $("setup").hidden = false;
      return;
    }
    if (shop.adminEmail !== u.email) {
      $("gate").hidden = false; $("app").hidden = true;
      $("gateMsg").innerHTML = shop
        ? `${esc(u.email)} is not the admin. Set <code>adminEmail</code> in <code>settings/shop</code>.`
        : `Can't read <code>settings/shop</code>. Create it in the Firebase console (see SETUP.md) with your email in <code>adminEmail</code> and <code>allowedEmails</code>, and publish the rules.`;
      return;
    }
    $("gate").hidden = true; $("app").hidden = false; $("toApp").hidden = false;
    fillSettings(shop);
    watchCustomerList();
    watchPhones();
    watchOrderList();
    showAsked(0);
    await refresh();
  });
}

async function refresh() {
  const snap = await getDocs(collection(db, "products"));
  current = snap.docs.map(d => ({ id: d.id, ...d.data() }));
  count("count", current.length);
  drawPrices();
}

function preview(products, source) {
  const pics = addPictures(products.filter(p => p.pics), current);
  const docs = [...keepPictures(keepConfirmed(products.filter(p => !p.pics).map(toDoc), current), current), ...pics.docs];
  const dup = docs.length - new Set(docs.map(d => d.id)).size;
  pending = { docs, plan: importPlan(docs, current) };
  const { add, change, keep, missing } = pending.plan;
  $("planText").innerHTML = `<b>${esc(source)}</b> has ${docs.length} items: <b>${add.length} new</b>, <b>${change.length} changed</b>, ${keep.length} the same.` +
    (dup ? ` <span class="bad">${dup} have the same name as another item and will be joined with it.</span>` : "") +
    (pics.unknown.length ? `<br><span class="bad">Only a picture, and not in the app, so left out: ${pics.unknown.slice(0, 8).map(esc).join(", ")}${pics.unknown.length > 8 ? "…" : ""}</span>` : "") +
    (missing.length ? `<br>${missing.length} are in the app but not in this file: ${missing.slice(0, 8).map(d => esc(d.name)).join(", ")}${missing.length > 8 ? "…" : ""}` : "");
  $("dropN").textContent = missing.length;
  $("drop").checked = false; $("drop").parentElement.hidden = !missing.length;
  $("plan").hidden = false; say(""); $("plan").scrollIntoView({ block: "nearest", behavior: "smooth" });
}

$("file").onchange = async e => {
  const f = e.target.files[0]; e.target.value = "";
  if (!f) return;
  try {
    const products = sheetToProducts(await f.text());
    if (!products.length) throw new Error("no product rows found");
    preview(products, f.name);
  } catch (err) { say("Couldn't read that file: " + err.message, true); }
};
$("sample").onclick = () => preview(PRODUCTS, "The sample list");
$("cancel").onclick = () => { pending = null; $("plan").hidden = true; };

$("apply").onclick = async () => {
  if (!pending) return;
  const { add, change, missing } = pending.plan;
  // The sheet replaces each product's details; sellCount and "last sold at" (from sales) are kept
  const sold = new Map(current.map(d => [d.id, d.sellCount || 0])), last = new Map(current.map(d => [d.id, d.lastSold]));
  const writes = [...add, ...change].map(d => b =>
    b.set(doc(db, "products", d.id), { ...d.doc, sellCount: sold.get(d.id) || 0, ...(last.get(d.id) ? { lastSold: last.get(d.id) } : {}), updatedAt: serverTimestamp() }));
  if ($("drop").checked) missing.forEach(d => writes.push(b => b.delete(doc(db, "products", d.id))));
  $("apply").disabled = true; say("Saving…");
  try {
    for (let i = 0; i < writes.length; i += 200) { // well under the 500-writes-per-batch limit
      const b = writeBatch(db);
      writes.slice(i, i + 200).forEach(w => w(b));
      await b.commit();
    }
    pending = null; $("plan").hidden = true;
    await refresh();
    say(`Done. ${add.length} added, ${change.length} changed${$("drop").checked ? `, ${missing.length} deleted` : ""}.`);
  } catch (err) { say("That didn't work, please try again. " + (err.code || err.message), true); }
  finally { $("apply").disabled = false; }
};

$("export").onclick = async () => {
  await refresh();
  const csv = docsToCSV([...current].sort((a, b) => a.name.localeCompare(b.name)));
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  a.download = `kadai-products-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
};

// ---- The lists under "Extra" load when their line is opened
const load = {};
document.querySelectorAll("details[data-load]").forEach(d => d.addEventListener("toggle", () => {
  if (!d.open) return;
  d.querySelectorAll(".rows").forEach(l => (l.innerHTML = none("Loading…"))); load[d.dataset.load]();
}));
load.logs = async () => {
  try {
    const snap = await getDocs(query(collection(db, "logs"), orderBy("at", "desc"), limit(50)));
    $("logs").innerHTML = snap.docs.map(d => {
      const l = d.data();
      return `<li><span><b class="${l.level === "error" ? "bad" : ""}">${esc(l.msg)}</b><small>${esc(new Date(l.at).toLocaleString("en-IN"))} · ${esc(l.level)} · v${esc(l.appVersion || "?")} ${esc(l.email || "")}</small></span>${l.stack ? `<pre>${esc(l.stack)}</pre>` : ""}</li>`;
    }).join("") || none("No problems. Good.");
  } catch (err) { $("logs").innerHTML = `<li class="bad">${esc(err.code || err.message)}</li>`; }
};

// ---- Shop settings: name, UPI, who may use the app
function fillSettings(shop) {
  $("setShop").value = shop.shopName || "";
  $("setUpi").value = shop.upiId || "";
  $("setUpiName").value = shop.upiName || "";
  $("setBuyPhone").value = shop.buyPhone || "";
  $("setEmails").value = (shop.allowedEmails || []).join(", ");
  $("rate").value = shop.partnerRate || "";
}
$("settings").onsubmit = async e => {
  e.preventDefault();
  const emails = $("setEmails").value.split(",").map(x => x.trim().toLowerCase()).filter(Boolean);
  const me = (auth.currentUser.email || "").toLowerCase();
  if (!emails.includes(me)) emails.unshift(me); // never lock yourself out
  try {
    await updateDoc(doc(db, "settings", "shop"), {
      shopName: $("setShop").value.trim(), upiId: $("setUpi").value.trim(), upiName: $("setUpiName").value.trim(), buyPhone: $("setBuyPhone").value.trim(), allowedEmails: emails,
    });
    $("setEmails").value = emails.join(", ");
    $("setMsg").textContent = "Saved ✓";
  } catch (err) { $("setMsg").textContent = "Failed: " + (err.code || err.message); }
};

// ---- Phones: approve a shop phone once (no login screen on the phones)
let stopPhones = null;
function watchPhones() {
  if (stopPhones) return;
  let asked = [], ok = [];
  const draw = () => {
    const ids = [...new Set([...asked.map(p => p.id), ...ok])];
    count("phoneCount", ids.filter(id => !ok.includes(id)).length || ok.length, ids.some(id => !ok.includes(id)));
    $("phones").innerHTML = ids.length ? ids.map(id => {
      const p = asked.find(x => x.id === id) || {}, on = ok.includes(id);
      const when = p.at && p.at.toDate ? p.at.toDate().toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : "";
      return `<li><span><b class="code">${esc(phoneCode(id))}</b><small>${esc(p.name || "Phone")}${when ? " · " + esc(when) : ""}${on ? " · allowed ✓" : ""}</small></span>` +
        (on ? `<button class="btn ghost" data-rm="${esc(id)}">Remove</button>`
            : `<button class="btn" data-ok="${esc(id)}">Allow</button><button class="btn ghost" data-rm="${esc(id)}">Not mine</button>`) + `</li>`;
    }).join("") : none("No phones yet. Open the shop app on a phone and it shows up here.");
  };
  const u1 = onSnapshot(collection(db, "phones"), snap => { asked = snap.docs.map(d => ({ id: d.id, ...d.data() })); draw(); },
    e => { $("phones").innerHTML = `<li class="bad">Can't read phones: ${esc(e.code)}. Publish the new firestore.rules.</li>`; });
  const u2 = onSnapshot(doc(db, "settings", "shop"), snap => { ok = (snap.data() || {}).phones || []; draw(); });
  stopPhones = () => { u1(); u2(); };
}
$("phones").onclick = async e => {
  const okId = e.target.dataset.ok, rmId = e.target.dataset.rm;
  if (!okId && !rmId) return;
  e.target.disabled = true;
  try {
    if (okId) await updateDoc(doc(db, "settings", "shop"), { phones: arrayUnion(okId) });
    else {
      await updateDoc(doc(db, "settings", "shop"), { phones: arrayRemove(rmId) });
      await deleteDoc(doc(db, "phones", rmId)).catch(() => {});
    }
  } catch (err) { e.target.disabled = false; $("phoneMsg").textContent = "That didn't work, please try again. " + (err.code || err.message); }
};

// ---- Customers and balances
let stopCust = null, people = [];
function watchCustomerList() {
  if (stopCust) return;
  stopCust = onSnapshot(collection(db, "customers"), snap => {
    people = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    const cs = people.filter(c => !c.partner || c.balance).sort((a, b) => (b.balance || 0) - (a.balance || 0));
    const due = cs.reduce((t, c) => t + Math.max(0, c.balance || 0), 0);
    $("custCount").textContent = due ? "₹" + Math.round(due).toLocaleString("en-IN") : "";
    $("customers").innerHTML = cs.map(c => `<li><span><b>${esc(c.nameTa || c.name)}</b><small>${c.nameTa && c.nameTa !== c.name ? esc(c.name) : ""}${c.lastAt ? " · " + esc(day(c.lastAt)) : ""}</small></span>
      <b class="${(c.balance || 0) > 0 ? "bad" : ""}">₹${Math.round(c.balance || 0).toLocaleString("en-IN")}</b></li>`).join("") || none("Nobody owes money.");
  }, err => { $("customers").innerHTML = `<li class="bad">${esc(err.code)}</li>`; });
}

// ---- Misses, grouped
load.misses = async () => {
  try {
    const snap = await getDocs(query(collection(db, "misses"), orderBy("at", "desc"), limit(300)));
    const by = new Map();
    for (const d of snap.docs) {
      const m = d.data(); if (m.kind === "asked") continue; // those are in "Asked for"
      const k = (m.text || "").trim().toLowerCase();
      if (!k) continue;
      const e = by.get(k) || { text: m.text, n: 0, last: 0, alts: new Set() };
      e.n++; e.last = Math.max(e.last, m.at || 0); (m.alts || []).slice(1).forEach(a => e.alts.add(a));
      by.set(k, e);
    }
    const rows = [...by.values()].sort((a, b) => b.n - a.n || b.last - a.last);
    $("misses").innerHTML = rows.map(e => `<li><span><b>${esc(e.text)}</b><small>${esc(day(e.last))}${e.alts.size ? " · or: " + [...e.alts].slice(0, 4).map(esc).join(" / ") : ""}</small></span><b>${e.n}×</b></li>`).join("") || none("Nothing. It understood everything.");
  } catch (err) { $("misses").innerHTML = `<li class="bad">${esc(err.code || err.message)}</li>`; }
};

const day = t => (t ? new Date(t).toLocaleDateString("en-IN", { day: "numeric", month: "short" }) : "");
const failed = (id, err) => { $(id).innerHTML = `<li class="bad">${esc(err.code || err.message)}</li>`; };
const wants = list => list.map(w => WANT_LABEL[w] || w).join(", ");

// ---- Asked for, but not in the shop: one week at a time, most asked first
let back = 0;
async function showAsked(n) {
  back = Math.max(0, n);
  const { from, to } = weekOf(Date.now(), back);
  $("askedWeek").textContent = back ? `${day(from)} to ${day(to)}` : "Last 7 days";
  $("askedNewer").disabled = !back;
  try {
    const snap = await getDocs(query(collection(db, "misses"), where("at", ">", from), where("at", "<=", to)));
    const rows = groupAsked(snap.docs.map(d => d.data()));
    if (!back) count("askedCount", rows.length);
    $("asked").innerHTML = rows.map(e => `<li><span><b>${esc(e.words)}${e.size ? `, ${esc(e.size)}` : ""}</b><small>${esc(day(e.last))}${e.want.length ? " · wanted " + esc(wants(e.want)) : ""}</small></span><b>${e.n}×</b></li>`).join("") || none("Nothing this week.");
  } catch (err) { failed("asked", err); }
}
$("askedOlder").onclick = () => showAsked(back + 1);
$("askedNewer").onclick = () => showAsked(back - 1);

// ---- To order: what she said ran out. A delivery said on the phone clears it too.
let stopOrders = null;
function watchOrderList() {
  if (stopOrders) return;
  stopOrders = onSnapshot(query(collection(db, "reorder"), where("done", "==", false)), snap => {
    const rows = sortList(snap.docs.map(d => ({ id: d.id, ...d.data() })));
    count("orderCount", rows.length, true);
    $("orders").innerHTML = rows.map(r => `<li><span><b>${esc(r.name)} ${esc(r.label || "")}${r.qty > 0 ? ` × ${esc(amountText(r))}` : ""}</b><small>${esc(day(r.requestedAt))}${r.sentAt ? ` · sent to the wholesaler ${esc(day(r.sentAt))}` : ""}</small></span>
      <button class="btn" data-done="${esc(r.id)}">Bought</button></li>`).join("") || none("Nothing to buy.");
  }, err => failed("orders", err));
}
$("orders").onclick = async e => {
  const id = e.target.dataset.done; if (!id) return;
  e.target.disabled = true;
  try { await updateDoc(doc(db, "reorder", id), { done: true }); } catch (err) { e.target.disabled = false; e.target.textContent = "Try again"; }
};

// ---- Each day's account: the night closes made in the shop app
const rs = n => "₹" + Math.round(n || 0).toLocaleString("en-IN");
load.days = async () => {
  try {
    const snap = await getDocs(query(collection(db, "ledger"), where(documentId(), ">=", `close-${dayKey(Date.now() - 45 * 86400000)}`), where(documentId(), "<", "close-~")));
    $("days").innerHTML = closings(snap.docs.map(d => ({ id: d.id, ...d.data() }))).map(c => {
      const date = new Date(`${c.day}T12:00`).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });
      return `<li><span><b>${esc(date)} · ${rs(c.total)}</b><small>${esc(c.bills)} bills · cash ${rs(c.cash)} · UPI ${rs(c.upi)}${c.credit ? ` · credit ${rs(c.credit)}` : ""}${c.out ? ` · taken out ${rs(c.out)}` : ""}</small></span>
        <b class="${c.diff ? "bad" : "good"}">${c.diff === 0 ? "✓ right" : c.diff < 0 ? `${rs(-c.diff)} short` : `${rs(c.diff)} extra`}</b></li>`;
    }).join("") || none("No day closed yet.");
  } catch (err) { failed("days", err); }
};

// ---- Plumbers and electricians: a month at a time. Paying writes a ledger entry; Undo writes a minus entry.
let monthBack = 0, month = null, owed = [];
load.partners = async () => {
  month = monthOf(Date.now(), monthBack);
  $("partMonth").textContent = new Date(month.from).toLocaleDateString("en-IN", { month: "long", year: "numeric" });
  $("partNewer").disabled = !monthBack;
  const rate = +$("rate").value || 0;
  try {
    const all = async q => (await getDocs(q)).docs.map(d => ({ id: d.id, ...d.data() }));
    const [bills, paid] = await Promise.all([
      all(query(collection(db, "bills"), where("at", ">=", month.from), where("at", "<", month.to))),
      all(query(collection(db, "ledger"), where("month", "==", month.key)))]);
    owed = partnerTotals(bills, paid, rate);
    $("partners").innerHTML = owed.map(p => {
      const who = people.find(c => c.id === p.id), t = who && TRADES[who.trade];
      return `<li><span><b>${esc((who && (who.nameTa || who.name)) || p.name)}</b><small>${t ? esc(t.en) + " · " : ""}${p.bills} bill${p.bills === 1 ? "" : "s"} · sales ${rs(p.sales)}</small></span>` +
        (!rate && !p.paid ? "" : `${p.paid ? `<small class="good">Paid ${rs(p.paid)} ✓</small>` : ""}${p.due ? `<b>${rs(p.due)}</b><button class="btn" data-pay="${esc(p.id)}">I paid this</button>` : p.paid ? `<button class="btn ghost" data-unpay="${esc(p.id)}">Undo</button>` : ""}`) + `</li>`;
    }).join("") || none("Nobody sent a customer this month.");
    $("partMsg").textContent = rate || !owed.length ? "" : "Enter your commission above to see what you owe.";
  } catch (err) { failed("partners", err); }
};
$("partOlder").onclick = () => { monthBack++; load.partners(); };
$("partNewer").onclick = () => { monthBack = Math.max(0, monthBack - 1); load.partners(); };
$("partners").onclick = async e => {
  const { pay, unpay } = e.target.dataset, p = owed.find(x => x.id === (pay || unpay)); if (!p) return;
  e.target.disabled = true;
  try {
    await setDoc(doc(collection(db, "ledger")), { kind: "commission", customerId: p.id, name: p.name, month: month.key, amount: pay ? p.due : -p.paid, at: Date.now() });
    await load.partners();
  } catch (err) { e.target.disabled = false; e.target.textContent = "Try again"; }
};
$("rateForm").onsubmit = async e => {
  e.preventDefault();
  try { await updateDoc(doc(db, "settings", "shop"), { partnerRate: Math.min(50, Math.max(0, +$("rate").value || 0)) }); await load.partners(); $("partMsg").textContent = "Saved ✓"; }
  catch (err) { $("partMsg").textContent = "Failed: " + (err.code || err.message); }
};

// ---- Prices typed at the counter, waiting for a yes
function drawPrices() {
  const rows = pricesToConfirm(current);
  count("priceCount", rows.length, true);
  $("prices").innerHTML = rows.map(r => `<li><span><b>${esc(r.name)} ${esc(r.label)}</b><small>${r.loose ? "1 metre · " : ""}sold ${esc(day(r.at))}</small></span>
    ₹<input type="number" inputmode="numeric" min="1" step="1" value="${esc(r.price)}" aria-label="Price">
    <button class="btn" data-id="${esc(r.id)}" data-key="${esc(r.key)}">OK</button></li>`).join("") || none("Nothing to check.");
}
$("prices").onclick = async e => {
  const { id, key } = e.target.dataset; if (!key) return;
  const price = Math.round(+e.target.parentElement.querySelector("input").value);
  if (!(price > 0)) return;
  e.target.disabled = true;
  try {
    const ref = doc(db, "products", id);
    await runTransaction(db, async t => { const s = await t.get(ref); if (s.exists()) t.update(ref, { ...confirmPrice(s.data(), key, price), updatedAt: serverTimestamp() }); });
    await refresh();
  } catch (err) { e.target.disabled = false; e.target.textContent = "Try again"; }
};

// ---- What the app has learned: what people want of each item, and the names it was taught
const LOOK = "look" + LOOKS; // photos taught to an older camera model are no longer used, so not listed
load.learned = async () => {
  try {
    const rows = (await getDocs(collection(db, "aliases"))).docs.map(d => ({ id: d.id, ...d.data() }));
    const name = id => (current.find(p => p.id === id) || { name: id }).name;
    const label = k => { const [kind, ...r] = k.split(":"), v = r.join(":"); return kind === "want" ? WANT_LABEL[v] || v : kind === "miss" ? `${v} (not stocked)` : kind === "word" ? `“${v}”` : v; };
    const total = r => Object.values(r.n || {}).reduce((a, b) => a + b, 0);
    $("wanted").innerHTML = rows.filter(r => r.type === "asked").sort((a, b) => total(b) - total(a)).slice(0, 60).map(r =>
      `<li><span><b>${esc(name(r.targetId))}</b><small>${Object.entries(r.n || {}).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, n]) => `${esc(label(k))} ${esc(n)}×`).join(" · ")}</small></span></li>`).join("") || none("Nothing yet.");
    $("taught").innerHTML = rows.filter(r => !r.off && ((["word", "barcode"].includes(r.type) && r.count > 0) || (r.type === LOOK && (r.ex || []).length))).map(r =>
      `<li><span><b>${r.type === LOOK ? `${r.ex.length} photo${r.ex.length > 1 ? "s" : ""}` : esc(r.phrase || r.code)}</b><small>means ${esc(name(r.targetId))}</small></span>
        <button class="btn ghost" data-forget="${esc(r.id)}" data-type="${esc(r.type)}">Forget</button></li>`).join("") || none("Nothing yet.");
  } catch (err) { failed("wanted", err); }
};
$("taught").onclick = async e => {
  const { forget, type } = e.target.dataset; if (!forget) return;
  e.target.disabled = true;
  try { await updateDoc(doc(db, "aliases", forget), type === LOOK ? { ex: [] } : { off: true, count: 0 }); e.target.closest("li").remove(); }
  catch (err) { e.target.disabled = false; e.target.textContent = "Try again"; }
};
