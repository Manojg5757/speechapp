import "./admin.css";
import { collection, doc, getDocs, limit, orderBy, query, serverTimestamp, setDoc, writeBatch } from "firebase/firestore";
import { auth, db, hasFirebase, onUser, signIn, signOut, getShop, catchErrors } from "./db.js";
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
    if (!u) { $("gate").hidden = false; $("app").hidden = true; $("gateMsg").textContent = "Sign in with the owner's email and password."; return; }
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
    $("gate").hidden = true; $("app").hidden = false;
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
