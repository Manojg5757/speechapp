// Short code of a phone that was allowed without a login (admin.html → Phones without a login)
export const phoneCode = uid => String(uid || "").replace(/[^a-z0-9]/gi, "").slice(0, 6).toUpperCase();
