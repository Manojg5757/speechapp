import "./admin.css";
import { arrayRemove, arrayUnion, collection, doc, getDocs, limit, onSnapshot, orderBy, query, serverTimestamp, writeBatch } from "firebase/firestore";
import { db, hasFirebase, onUser, signIn, signOut, getShop, catchErrors, deviceCode } from "./db.js";
import { sheetToProducts } from "./sheet.js";
import { toDoc, docsToCSV, importPlan } from "./productDocs.js";
import { PRODUCTS } from "./products.js";

catchErrors();
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const say = (msg, bad) => { $("status").textContent = msg; $("status").classList.toggle("bad", !!bad); };

let current = [], pending = null;

if (!hasFirebase) {
  $("gateMsg").textContent = "No Firebase config. Copy .env.example to .env and fill it in.";
  $("in").hidden = true;
} else {
  $("in").onclick = () => signIn().catch(e => { $("gateMsg").textContent = "Sign-in failed: " + (e.code || e.message); });
  $("out").onclick = () => signOut();
  onUser(async u => {
    $("who").textContent = u ? u.email : "";
    $("out").hidden = !u;
    if (!u) { $("gate").hidden = false; $("app").hidden = true; return; }
    const shop = await getShop();
    if (!shop || shop.adminEmail !== u.email) {
      $("gate").hidden = false; $("app").hidden = true;
      $("gateMsg").innerHTML = shop
        ? `${esc(u.email)} is not the admin. Set <code>adminEmail</code> in <code>settings/shop</code>.`
        : `Can't read <code>settings/shop</code>. Create it in the Firebase console (see SETUP.md) with your email in <code>adminEmail</code> and <code>allowedEmails</code>, and publish the rules.`;
      return;
    }
    $("gate").hidden = true; $("app").hidden = false;
    watchDevices();
    await refresh();
  });
}

async function refresh() {
  const snap = await getDocs(collection(db, "products"));
  current = snap.docs.map(d => ({ id: d.id, ...d.data() }));
  $("count").textContent = `· ${current.length} in Firestore`;
}

function preview(products, source) {
  const docs = products.map(toDoc);
  const dup = docs.length - new Set(docs.map(d => d.id)).size;
  pending = { docs, plan: importPlan(docs, current) };
  const { add, change, keep, missing } = pending.plan;
  $("planText").innerHTML = `<b>${esc(source)}</b>: ${docs.length} products — <b>${add.length}</b> new, <b>${change.length}</b> changed, ${keep.length} unchanged.` +
    (dup ? ` <span class="bad">${dup} share a name with another product and will be merged.</span>` : "") +
    (missing.length ? `<br>${missing.length} in Firestore but not in this file: ${missing.slice(0, 8).map(d => esc(d.name)).join(", ")}${missing.length > 8 ? "…" : ""}` : "");
  $("dropN").textContent = missing.length;
  $("drop").checked = false; $("drop").parentElement.hidden = !missing.length;
  $("plan").hidden = false; say("");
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
$("sample").onclick = () => preview(PRODUCTS, "Sample products");
$("cancel").onclick = () => { pending = null; $("plan").hidden = true; };

$("apply").onclick = async () => {
  if (!pending) return;
  const { add, change, missing } = pending.plan;
  // The sheet replaces each product's details; only sellCount (learned from sales) is kept
  const sold = new Map(current.map(d => [d.id, d.sellCount || 0]));
  const writes = [...add, ...change].map(d => b =>
    b.set(doc(db, "products", d.id), { ...d.doc, sellCount: sold.get(d.id) || 0, updatedAt: serverTimestamp() }));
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
    say(`Done: ${add.length} added, ${change.length} updated${$("drop").checked ? `, ${missing.length} deleted` : ""}.`);
  } catch (err) { say("Import failed: " + (err.code || err.message), true); }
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

$("loadLogs").onclick = async () => {
  try {
    const snap = await getDocs(query(collection(db, "logs"), orderBy("at", "desc"), limit(50)));
    $("logs").innerHTML = snap.docs.map(d => {
      const l = d.data();
      return `<li><b class="${l.level === "error" ? "bad" : ""}">${esc(l.level)}</b> ${esc(new Date(l.at).toLocaleString("en-IN"))} · v${esc(l.appVersion || "?")} · ${esc(l.email || "")}<br>${esc(l.msg)}${l.stack ? `<pre>${esc(l.stack)}</pre>` : ""}</li>`;
    }).join("") || "<li>No logs.</li>";
  } catch (err) { $("logs").innerHTML = `<li class="bad">${esc(err.code || err.message)}</li>`; }
};

// ---- Phones: allow / remove. Allowing adds the phone to settings/shop.allowedUids (what
// the rules check) and marks devices/{uid}.allowed (what the phone watches), in one write.
let stopDevices = null;
function watchDevices() {
  if (stopDevices) return;
  stopDevices = onSnapshot(collection(db, "devices"), snap => {
    const ds = snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (a.allowed - b.allowed) || (b.firstSeen || 0) - (a.firstSeen || 0));
    $("devices").innerHTML = ds.map(d => `<li class="${d.allowed ? "" : "pending"}">
      <b class="code">${esc(deviceCode(d.id))}</b>
      <span>${d.allowed ? `<b>${esc(d.name || "Allowed")}</b>` : "Waiting"} · first seen ${d.firstSeen ? esc(new Date(d.firstSeen).toLocaleString("en-IN")) : "?"}<br><small class="muted">${esc(phoneOf(d.ua))}</small></span>
      ${d.allowed
        ? `<button class="btn ghost" data-remove="${esc(d.id)}">Remove</button>`
        : `<input placeholder="Name, e.g. Amma phone" data-name="${esc(d.id)}"><button class="btn" data-allow="${esc(d.id)}">Allow</button>`}
    </li>`).join("") || "<li class=\"muted\">No phones yet. Open the app on her phone first.</li>";
  }, e => { $("devices").innerHTML = `<li class="bad">${esc(e.code)}</li>`; });
}
const phoneOf = ua => (String(ua || "").match(/\(([^)]+)\)/) || [, ua || ""])[1];

$("devices").onclick = async e => {
  const allow = e.target.closest("[data-allow]"), remove = e.target.closest("[data-remove]");
  if (!allow && !remove) return;
  const uid = (allow || remove).dataset.allow || (allow || remove).dataset.remove;
  const b = writeBatch(db);
  if (allow) {
    const name = ($(`devices`).querySelector(`[data-name="${CSS.escape(uid)}"]`).value || "").trim() || "Phone " + deviceCode(uid);
    b.update(doc(db, "settings", "shop"), { allowedUids: arrayUnion(uid) });
    b.update(doc(db, "devices", uid), { allowed: true, name, allowedAt: Date.now() });
  } else {
    if (!confirm("Remove this phone? It will stop seeing the shop's data.")) return;
    b.update(doc(db, "settings", "shop"), { allowedUids: arrayRemove(uid) });
    b.update(doc(db, "devices", uid), { allowed: false });
  }
  try { await b.commit(); } catch (err) { alert("Failed: " + (err.code || err.message)); }
};
