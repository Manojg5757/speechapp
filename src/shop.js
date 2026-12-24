import { collection, doc, increment, onSnapshot, query, serverTimestamp, where, writeBatch } from "firebase/firestore";
import { db, hasFirebase, log } from "./db.js";

/*
  Everything the counter writes. Each action is one batch with ids made on the phone,
  so it's saved at once on the phone, sent when there's internet, and never doubled.
  We never wait for the server (that would hang offline). Nothing is deleted: Undo
  writes the opposite entry (PLAN.md §5).
*/
const send = (b, what) => { if (hasFirebase) b.commit().catch(e => log("error", `${what}: ${e.code || e.message}`)); };
const newId = name => doc(collection(db, name)).id;

export function watchCustomers(cb) {
  if (!hasFirebase) { cb([]); return () => {}; }
  return onSnapshot(collection(db, "customers"), s => cb(s.docs.map(d => ({ id: d.id, ...d.data() }))),
    e => log("warn", "customers: " + e.code));
}
export function watchShop(cb) {
  if (!hasFirebase) { cb({}); return () => {}; }
  return onSnapshot(doc(db, "settings", "shop"), s => cb(s.exists() ? s.data() : {}), () => cb({}));
}

export function newCustomer(name) {
  const c = { id: hasFirebase ? newId("customers") : "local-" + Date.now(), name, aliases: [], kind: "walkin", balance: 0, lastAt: Date.now() };
  if (/[஀-௿]/.test(name)) c.nameTa = name;
  if (hasFirebase) { const b = writeBatch(db); const { id, ...data } = c; b.set(doc(db, "customers", id), data); send(b, "customer"); }
  return c;
}

// Loose metres come off the coil they were cut from; 10 m or 2 kg counts as one sale
const stockOf = x => ({ id: x.stockId || x.variantId, qty: Math.round(x.qty * (x.stockPer || 1) * 1000) / 1000 });
const soldCount = x => (x.unit ? 1 : x.qty);

// Sale: bill + stock down + stock moves + sell counts (+ credit entry and balance)
export function closeBill(items, payMode, customer) {
  const total = items.reduce((t, x) => t + x.amount, 0);
  const billId = hasFirebase ? newId("bills") : "local-" + Date.now();
  const ledgerId = payMode === "credit" && customer ? (hasFirebase ? newId("ledger") : "l-" + Date.now()) : null;
  if (hasFirebase) {
    const b = writeBatch(db), at = Date.now();
    b.set(doc(db, "bills", billId), {
      items: items.map(({ variantId, productId, name, label, qty, unitPrice, amount, unit }) => ({ variantId, productId, name, label, qty, unitPrice, amount, ...(unit ? { unit } : {}) })),
      total, priceMode: "walkin", payMode, customerId: customer ? customer.id : null, status: "closed", at, createdAt: serverTimestamp(),
    });
    for (const x of items) {
      const s = stockOf(x);
      b.set(doc(db, "stock", s.id), { productId: x.productId, qty: increment(-s.qty), updatedAt: at }, { merge: true });
      b.set(doc(db, "stockMoves", newId("stockMoves")), { variantId: s.id, delta: -s.qty, reason: "sale", refId: billId, at });
      if (x.productId) b.set(doc(db, "products", x.productId), {
        sellCount: increment(soldCount(x)),
        // no price in the list: remember what it was sold for, until the owner confirms it
        ...(x.noPrice ? { lastSold: { [x.variantId]: { price: x.unitPrice, at, ok: false } } } : {}),
      }, { merge: true });
    }
    if (ledgerId) {
      b.set(doc(db, "ledger", ledgerId), { customerId: customer.id, kind: "credit", amount: total, billId, at });
      b.set(doc(db, "customers", customer.id), { balance: increment(total), lastAt: at }, { merge: true });
    }
    send(b, "bill");
  }
  return { billId, items, total, payMode, customerId: customer ? customer.id : null, ledgerId };
}

// Undo a sale: bill void, stock back, credit reversed
export function voidBill(sale) {
  if (!hasFirebase) return;
  const b = writeBatch(db), at = Date.now();
  b.update(doc(db, "bills", sale.billId), { status: "void", voidAt: at });
  for (const x of sale.items) {
    const s = stockOf(x);
    b.set(doc(db, "stock", s.id), { qty: increment(s.qty), updatedAt: at }, { merge: true });
    b.set(doc(db, "stockMoves", newId("stockMoves")), { variantId: s.id, delta: s.qty, reason: "undo", refId: sale.billId, at });
    if (x.productId) b.set(doc(db, "products", x.productId), { sellCount: increment(-soldCount(x)) }, { merge: true });
  }
  if (sale.ledgerId) {
    b.set(doc(db, "ledger", newId("ledger")), { customerId: sale.customerId, kind: "reversal", amount: -sale.total, reversedId: sale.ledgerId, billId: sale.billId, at });
    b.set(doc(db, "customers", sale.customerId), { balance: increment(-sale.total) }, { merge: true });
  }
  send(b, "void bill");
}

// Credit given (+) or payment received (−) outside a bill
export function ledgerEntry(customer, kind, amount, note) {
  const id = hasFirebase ? newId("ledger") : "l-" + Date.now(), delta = kind === "credit" ? amount : -amount;
  if (hasFirebase) {
    const b = writeBatch(db), at = Date.now();
    b.set(doc(db, "ledger", id), { customerId: customer.id, kind, amount, note: note || "", at });
    b.set(doc(db, "customers", customer.id), { balance: increment(delta), lastAt: at }, { merge: true });
    send(b, kind);
  }
  return { id, customerId: customer.id, kind, amount, delta };
}
export function reverseLedger(entry) {
  if (!hasFirebase) return;
  const b = writeBatch(db), at = Date.now();
  b.set(doc(db, "ledger", newId("ledger")), { customerId: entry.customerId, kind: "reversal", amount: -entry.delta, reversedId: entry.id, at });
  b.set(doc(db, "customers", entry.customerId), { balance: increment(-entry.delta) }, { merge: true });
  send(b, "reversal");
}

// ---- Stock said out loud. rows: [{ id (variant or product id), productId, name, label, qty }]
let openOrders = new Map(); // things already on the "to order" list
export function watchOrders() {
  if (!hasFirebase) return;
  onSnapshot(query(collection(db, "reorder"), where("done", "==", false)), s => (openOrders = new Map(s.docs.map(d => [d.id, d.data()]))),
    e => log("warn", "orders: " + e.code));
}
// "டேப் தீர்ந்துடுச்சு" → on the owner's "to order" list. Returns its Undo.
export function ranOut(rows) {
  const fresh = rows.filter(r => !openOrders.has(r.id)), at = Date.now();
  const put = (list, done) => {
    if (!hasFirebase || !list.length) return;
    const b = writeBatch(db);
    list.forEach(r => b.set(doc(db, "reorder", r.id), { name: r.name, label: r.label || "", productId: r.productId, source: "voice", requestedAt: at, done, notified: false }, { merge: true }));
    send(b, "ran out");
  };
  put(fresh, false);
  return () => put(fresh, true);
}
// "20 பைப் வந்துச்சு" → stock up, and off the "to order" list. Returns its Undo.
export function stockCame(rows) {
  const refId = hasFirebase ? newId("stockMoves") : "local";
  const orders = [...new Set(rows.flatMap(r => [r.id, r.productId]))].filter(id => openOrders.has(id));
  const put = (sign, reason) => {
    if (!hasFirebase) return;
    const b = writeBatch(db), at = Date.now();
    for (const r of rows) {
      b.set(doc(db, "stock", r.id), { productId: r.productId, qty: increment(sign * r.qty), updatedAt: at }, { merge: true });
      b.set(doc(db, "stockMoves", newId("stockMoves")), { variantId: r.id, delta: sign * r.qty, reason, refId, at });
    }
    orders.forEach(id => b.set(doc(db, "reorder", id), { done: sign > 0 }, { merge: true }));
    send(b, reason);
  };
  put(1, "arrival");
  return () => put(-1, "undo");
}

// Asked for, but not in the shop (or not in that size): the owner's weekly list (asked.js)
export function logAsked({ text, words, size, want, productId, name }, alts, lang) {
  if (!hasFirebase || !(words || text)) return;
  const b = writeBatch(db), cut = s => String(s || "").slice(0, 200);
  b.set(doc(db, "misses", newId("misses")), { kind: "asked", text: cut(text), words: cut(words), size: cut(size), want: (want || []).slice(0, 6),
    productId: productId || "", name: name || "", alts: (alts || []).slice(0, 5).map(cut), lang: lang || "", at: Date.now() });
  send(b, "asked");
}

// Phrases the app didn't understand: the owner maps them to products later (admin.html)
export function logMiss(text, alts, lang) {
  if (!hasFirebase || !text) return;
  const b = writeBatch(db);
  b.set(doc(db, "misses", newId("misses")), { text: String(text).slice(0, 200), alts: (alts || []).slice(0, 5).map(a => String(a).slice(0, 200)), lang: lang || "", at: Date.now() });
  send(b, "miss");
}
