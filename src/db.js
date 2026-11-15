import { initializeApp } from "firebase/app";
import {
  initializeFirestore, persistentLocalCache, persistentMultipleTabManager,
  collection, doc, onSnapshot, setDoc, getDoc, serverTimestamp, connectFirestoreEmulator,
} from "firebase/firestore";
import {
  getAuth, GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signInWithRedirect, signOut as fbSignOut,
  connectAuthEmulator, signInWithCredential,
} from "firebase/auth";

/*
  Firebase, set up once. The config comes from .env (see .env.example); with no
  .env the app runs on the sample products in products.js (local dev).

  Firestore keeps a copy of everything on the phone and queues writes while
  offline, then sends them when the internet comes back. Every doc we create
  gets its id on the phone, so a retried write can never make a duplicate.
*/

// Each value written out in full, so the build swaps it in and drops unused code
const config = {
  apiKey: import.meta.env.VITE_FB_API_KEY,
  authDomain: import.meta.env.VITE_FB_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FB_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FB_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FB_SENDER_ID,
  appId: import.meta.env.VITE_FB_APP_ID,
};
export const hasFirebase = Boolean(config.apiKey && config.projectId);
export const APP_VERSION = typeof __APP_VERSION__ === "string" ? __APP_VERSION__ : "dev";

let db = null, auth = null;
if (hasFirebase) {
  const app = initializeApp(config);
  try {
    db = initializeFirestore(app, {
      localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
      ignoreUndefinedProperties: true,
    });
  } catch (e) {
    // e.g. private browsing with no IndexedDB: still works, just without the offline copy
    db = initializeFirestore(app, { ignoreUndefinedProperties: true });
  }
  auth = getAuth(app); // remembers the sign-in on this phone (IndexedDB)

  // Test builds only (VITE_FB_EMULATOR=127.0.0.1): use the local emulators, and let
  // the browser test sign in as a fake Google account. Never set on Render.
  const emu = import.meta.env.VITE_FB_EMULATOR;
  if (emu) {
    connectFirestoreEmulator(db, emu, 8080);
    connectAuthEmulator(auth, `http://${emu}:9099`, { disableWarnings: true });
    window.__testSignIn = email => signInWithCredential(auth,
      GoogleAuthProvider.credential(JSON.stringify({ sub: email, email, email_verified: true })));
  }
}
export { db, auth };

// ---- Sign-in: Google, once per phone
let user = null;
export const currentUser = () => user;

export function onUser(cb) {
  if (!hasFirebase) { cb(null); return () => {}; }
  return onAuthStateChanged(auth, u => { user = u; if (u) flushLogs(); cb(u); });
}

export async function signIn() {
  const p = new GoogleAuthProvider();
  p.setCustomParameters({ prompt: "select_account" });
  try { await signInWithPopup(auth, p); }
  catch (e) {
    if (e.code === "auth/popup-blocked" || e.code === "auth/operation-not-supported-in-this-environment") return signInWithRedirect(auth, p);
    if (e.code === "auth/popup-closed-by-user" || e.code === "auth/cancelled-popup-request") return;
    throw e;
  }
}
export const signOut = () => auth && fbSignOut(auth);

// ---- Shop settings (adminEmail, allowedEmails…). Null when this account isn't allowed.
export async function getShop() {
  try { const s = await getDoc(doc(db, "settings", "shop")); return s.exists() ? s.data() : null; }
  catch (e) { return null; }
}

// ---- Products: live list from Firestore (served from the phone's copy when offline)
export function watchProducts(onList, onError) {
  return onSnapshot(collection(db, "products"),
    snap => onList(snap.docs.map(d => ({ id: d.id, ...d.data() })), snap.metadata.fromCache),
    e => { log("warn", "products: " + e.code); onError && onError(e); });
}

export async function saveProduct(id, data) {
  await setDoc(doc(db, "products", id), { ...data, updatedAt: serverTimestamp() }, { merge: true });
}

// ---- Logs for the owner (never shown to her). Kept on the phone until someone is signed in.
const LOG_KEY = "pendingLogs";
let logged = 0;
export function log(level, msg, stack) {
  if (logged++ > 30) return; // a crash loop must not eat the free quota
  const e = { level, msg: String(msg).slice(0, 500), stack: stack ? String(stack).slice(0, 2000) : "", at: Date.now(), appVersion: APP_VERSION };
  try { console[level === "error" ? "error" : "warn"]("[kadai]", e.msg); } catch (x) {}
  if (user && db) return writeLog(e);
  try {
    const q = JSON.parse(localStorage.getItem(LOG_KEY) || "[]"); q.push(e);
    localStorage.setItem(LOG_KEY, JSON.stringify(q.slice(-50)));
  } catch (x) {}
}
function writeLog(e) {
  const ref = doc(collection(db, "logs"));
  setDoc(ref, { ...e, ua: navigator.userAgent.slice(0, 200), email: user.email || "" }).catch(() => {});
}
function flushLogs() {
  try {
    const q = JSON.parse(localStorage.getItem(LOG_KEY) || "[]");
    localStorage.removeItem(LOG_KEY);
    q.forEach(writeLog);
  } catch (x) {}
}

// Catch everything that would otherwise go unnoticed, and send it to the log
export function catchErrors() {
  addEventListener("error", e => log("error", e.message || "error", e.error && e.error.stack));
  addEventListener("unhandledrejection", e => {
    const r = e.reason || {};
    log("error", "promise: " + (r.message || r.code || String(r)), r.stack);
  });
}
