// Security rules tests. Run with the emulator: npm run test:rules
// (skipped by plain `npm test`, which has no emulator)
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { deleteApp, initializeApp } from "firebase/app";
import { addDoc, collection, connectFirestoreEmulator, deleteDoc, doc, getDoc, getFirestore, serverTimestamp, setDoc, terminate, updateDoc } from "firebase/firestore";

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
// An email + password account (made in the console; not "verified")
function pw(email) {
  const app = initializeApp({ projectId: PROJECT, apiKey: "test" }, "w" + apps.length);
  apps.push(app);
  const db = getFirestore(app);
  const [h, p] = HOST.split(":");
  connectFirestoreEmulator(db, h, +p, { mockUserToken: { user_id: "pw-" + email, email, email_verified: false, firebase: { sign_in_provider: "password" } } });
  return db;
}
function anon(uid) {
  const app = initializeApp({ projectId: PROJECT, apiKey: "test" }, "a" + apps.length);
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
  let owner, mom, stranger, nobody, unverified, momPw, ownerPw, strangerPw, anonymous;

  beforeAll(() => {
    owner = as(OWNER); mom = as(MOM); stranger = as(STRANGER); nobody = as(null); unverified = as(MOM, false);
    momPw = pw(MOM); ownerPw = pw(OWNER); strangerPw = pw(STRANGER); anonymous = anon("x");
  });
  beforeEach(async () => {
    await fetch(`http://${HOST}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: "DELETE" });
    await seed("settings/shop", { adminEmail: OWNER, allowedEmails: [OWNER, MOM], shopName: "Test" });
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
  it("email + password accounts on the list work", async () => {
    await ok(getDoc(doc(momPw, "products/pvc-elbow")));
    await ok(updateDoc(doc(momPw, "products/pvc-elbow"), { sellCount: 2 }));
    await denied(updateDoc(doc(momPw, "settings/shop"), { allowedEmails: [MOM, STRANGER] }));
    await ok(updateDoc(doc(ownerPw, "settings/shop"), { shopName: "Owner via password" }));
  });
  it("email + password accounts not on the list, and anonymous users, are blocked", async () => {
    await denied(getDoc(doc(strangerPw, "products/pvc-elbow")));
    await denied(getDoc(doc(anonymous, "products/pvc-elbow")));
    await denied(setDoc(doc(anonymous, "ledger/x"), { amount: 1 }));
  });
  it("an approved phone (anonymous id in settings/shop.phones) works", async () => {
    await seed("settings/shop", { adminEmail: OWNER, allowedEmails: [OWNER, MOM], phones: ["phone1"], shopName: "Test" });
    const phone = anon("phone1");
    await ok(getDoc(doc(phone, "products/pvc-elbow")));
    await ok(setDoc(doc(phone, "ledger/p1"), { amount: 1 }));
    await denied(deleteDoc(doc(phone, "products/pvc-elbow")));
    await denied(setDoc(doc(phone, "settings/shop"), { phones: ["phone1", "x"] }, { merge: true }));
  });
  it("a new phone can only ask to be approved, once, for itself", async () => {
    const phone = anon("phone2");
    await denied(getDoc(doc(phone, "products/pvc-elbow")));
    await ok(setDoc(doc(phone, "phones/phone2"), { name: "Android · Test", at: serverTimestamp() }));
    await ok(getDoc(doc(phone, "phones/phone2")));
    await denied(setDoc(doc(phone, "phones/phone2"), { name: "again", at: serverTimestamp() }));
    await denied(setDoc(doc(phone, "phones/other"), { name: "x", at: serverTimestamp() }));
    await denied(setDoc(doc(anon("phone3"), "phones/phone3"), { name: "x", at: serverTimestamp(), phones: ["phone3"] }));
    await denied(getDoc(doc(anon("phone3"), "phones/phone2")));
    await ok(getDoc(doc(owner, "phones/phone2")));
    await denied(deleteDoc(doc(mom, "phones/phone2")));
    await ok(deleteDoc(doc(owner, "phones/phone2")));
  });
  it("unknown collections are closed", async () => {
    await denied(setDoc(doc(mom, "other/x"), { a: 1 }));
  });
});
