// Security rules tests. Run with the emulator: npm run test:rules
// (skipped by plain `npm test`, which has no emulator)
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { deleteApp, initializeApp } from "firebase/app";
import { addDoc, collection, connectFirestoreEmulator, deleteDoc, doc, getDoc, getFirestore, setDoc, terminate, updateDoc } from "firebase/firestore";

const HOST = process.env.FIRESTORE_EMULATOR_HOST;
const PROJECT = "demo-kadai";
const OWNER = "owner@example.com", MOM = "mom@example.com", STRANGER = "someone@example.com";
const base = `http://${HOST}/v1/projects/${PROJECT}/databases/(default)/documents`;

// Seed data as the emulator's admin ("Bearer owner" skips the rules)
async function seed(path, fields) {
  const toVal = v => Array.isArray(v) ? { arrayValue: { values: v.map(toVal) } }
    : typeof v === "number" ? { integerValue: String(v) } : { stringValue: String(v) };
  const body = { fields: Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, toVal(v)])) };
  const r = await fetch(`${base}/${path}`, { method: "PATCH", headers: { Authorization: "Bearer owner", "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error(await r.text());
}

const apps = [];
function phone(uid) {
  const app = initializeApp({ projectId: PROJECT, apiKey: "test" }, "p" + apps.length);
  apps.push(app);
  const db = getFirestore(app);
  const [h, p] = HOST.split(":");
  connectFirestoreEmulator(db, h, +p, { mockUserToken: { user_id: uid, firebase: { sign_in_provider: "anonymous" } } });
  return db;
}
function as(email, verified = true) {
  const app = initializeApp({ projectId: PROJECT, apiKey: "test" }, "u" + apps.length);
  apps.push(app);
  const db = getFirestore(app);
  const [h, p] = HOST.split(":");
  connectFirestoreEmulator(db, h, +p, email ? { mockUserToken: { user_id: email, email, email_verified: verified } } : undefined);
  return db;
}
const ok = p => expect(p).resolves.not.toThrow();
const denied = p => expect(p).rejects.toMatchObject({ code: "permission-denied" });

describe.skipIf(!HOST)("firestore.rules", () => {
  let owner, mom, stranger, nobody, unverified, momPhone, newPhone;

  beforeAll(() => {
    owner = as(OWNER); mom = as(MOM); stranger = as(STRANGER); nobody = as(null); unverified = as(MOM, false);
    momPhone = phone("amma-phone"); newPhone = phone("new-phone");
  });
  beforeEach(async () => {
    await fetch(`http://${HOST}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: "DELETE" });
    await seed("settings/shop", { adminEmail: OWNER, allowedEmails: [OWNER, MOM], allowedUids: ["amma-phone"], shopName: "Test" });
    await seed("products/pvc-elbow", { name: "PVC elbow", sellCount: 0 });
    await seed("ledger/l1", { customerId: "c1", kind: "credit", amount: 250 });
    await seed("bills/b1", { total: 52, status: "closed" });
  });
  afterAll(async () => { for (const a of apps) { await terminate(getFirestore(a)); await deleteApp(a); } });

  it("lets allowed people read products", async () => {
    await ok(getDoc(doc(mom, "products/pvc-elbow")));
    await ok(getDoc(doc(owner, "products/pvc-elbow")));
  });
  it("blocks everyone else", async () => {
    await denied(getDoc(doc(stranger, "products/pvc-elbow")));
    await denied(getDoc(doc(nobody, "products/pvc-elbow")));
    await denied(getDoc(doc(unverified, "products/pvc-elbow")));
    await denied(setDoc(doc(stranger, "products/x"), { name: "x" }));
  });
  it("only the owner changes settings", async () => {
    await ok(getDoc(doc(mom, "settings/shop")));
    await denied(updateDoc(doc(mom, "settings/shop"), { allowedEmails: [MOM, STRANGER] }));
    await ok(updateDoc(doc(owner, "settings/shop"), { shopName: "New" }));
  });
  it("she can sell (update products) but only the owner deletes them", async () => {
    await ok(updateDoc(doc(mom, "products/pvc-elbow"), { sellCount: 1 }));
    await denied(deleteDoc(doc(mom, "products/pvc-elbow")));
    await ok(deleteDoc(doc(owner, "products/pvc-elbow")));
  });
  it("money records are never deleted or edited", async () => {
    await ok(setDoc(doc(mom, "ledger/l2"), { kind: "payment", amount: 100 }));
    await denied(updateDoc(doc(mom, "ledger/l1"), { amount: 1 }));
    await denied(deleteDoc(doc(mom, "ledger/l1")));
    await denied(deleteDoc(doc(owner, "ledger/l1")));
    await ok(updateDoc(doc(mom, "bills/b1"), { status: "void" }));
    await denied(deleteDoc(doc(owner, "bills/b1")));
  });
  it("phones write logs; only the owner reads them", async () => {
    const ref = await addDoc(collection(mom, "logs"), { level: "error", msg: "x", at: 1 });
    await denied(getDoc(doc(mom, "logs", ref.id)));
    await ok(getDoc(doc(owner, "logs", ref.id)));
    await denied(addDoc(collection(stranger, "logs"), { msg: "spam" }));
  });
  it("an allowed phone works with no sign-in; a new phone doesn't", async () => {
    await ok(getDoc(doc(momPhone, "products/pvc-elbow")));
    await ok(updateDoc(doc(momPhone, "products/pvc-elbow"), { sellCount: 2 }));
    await denied(getDoc(doc(newPhone, "products/pvc-elbow")));
    await denied(setDoc(doc(newPhone, "ledger/x"), { amount: 1 }));
  });
  it("a phone registers itself but can't allow itself", async () => {
    await ok(setDoc(doc(newPhone, "devices/new-phone"), { allowed: false, ua: "x" }));
    await ok(getDoc(doc(newPhone, "devices/new-phone")));
    await denied(updateDoc(doc(newPhone, "devices/new-phone"), { allowed: true }));
    await denied(setDoc(doc(newPhone, "devices/other"), { allowed: false }));
    await denied(setDoc(doc(stranger, "devices/someone@example.com"), { allowed: true }));
    await denied(updateDoc(doc(newPhone, "settings/shop"), { allowedUids: ["new-phone"] }));
    await denied(updateDoc(doc(momPhone, "settings/shop"), { allowedUids: ["amma-phone", "new-phone"] }));
  });
  it("the owner allows a phone", async () => {
    await ok(setDoc(doc(newPhone, "devices/new-phone"), { allowed: false }));
    await ok(updateDoc(doc(owner, "settings/shop"), { allowedUids: ["amma-phone", "new-phone"] }));
    await ok(updateDoc(doc(owner, "devices/new-phone"), { allowed: true }));
    await ok(getDoc(doc(newPhone, "products/pvc-elbow")));
  });
  it("unknown collections are closed", async () => {
    await denied(setDoc(doc(mom, "other/x"), { a: 1 }));
  });
});
