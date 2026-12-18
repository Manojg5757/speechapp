// Small helpers for approving a shop phone (no login screen).

// Short code shown on the phone and in admin.html, so the owner can tell phones apart
export const phoneCode = uid => String(uid || "").replace(/[^a-z0-9]/gi, "").slice(0, 6).toUpperCase();

// A readable name for the phone from its browser, e.g. "Android · SM-A145F"
export function deviceName(ua = "") {
  const m = /Android[^;)]*;\s*(?:[a-z]{2}[-_][a-z]{2};\s*)?([^;)]+?)(?:\s+Build\/|\))/i.exec(ua);
  if (m && m[1] && !/^K$/i.test(m[1].trim())) return ("Android · " + m[1].trim()).slice(0, 40);
  if (/Android/i.test(ua)) return "Android phone";
  if (/iPhone|iPad/i.test(ua)) return "iPhone";
  if (/Windows/i.test(ua)) return "Windows computer";
  if (/Mac OS X|Macintosh/i.test(ua)) return "Mac";
  return "Phone";
}
