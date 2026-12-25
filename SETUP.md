# Setup (owner, once)

You have already: created the Firebase project, added the web app, turned on
sign-in and created Firestore (asia-south1). The web config is in `.env`
(not in git; `.env.example` lists the names).

## 0. Sign-in accounts (email + password)

1. Firebase console → **Authentication → Sign-in method**: **Email/Password** enabled.
   **Anonymous** is no longer needed; leave it on only while an old phone still opens without a login.
2. **Authentication → Users → Add user**: one for you (admin.html and the shop app) and one for
   the shop phone. Give the shop phone its own: your account on her phone would open admin.html there too.
3. **Authentication → Settings → User actions**: untick **Enable create (sign-up)**,
   so nobody else can make an account from the app's public key.

## 1. Who may use the app: `settings/shop`

Firebase console → **Firestore Database → Data → Start collection**

- Collection ID: `settings`
- Document ID: `shop`
- Fields:
  - `adminEmail` (string): your email (from step 0)
  - `allowedEmails` (array of strings): every email that may open the shop app, yours too.
    Later you can add one in admin.html → Shop settings.
  - `shopName` (string): the shop's name

Emails are kept here, not in the code, because the GitHub repo is public.

## 2. Publish the security rules

Firebase console → **Firestore Database → Rules**: replace everything with the contents of
[`firestore.rules`](firestore.rules), then **Publish**.
(Or from this folder: `npx firebase login`, then `npx firebase deploy --only firestore:rules`.)

Until the rules are published, Firestore stays in "production mode" (everything blocked),
so the app can't read products.

## 3. Render

Render dashboard → the static site:

- **Environment**: add the six `VITE_FB_*` values from your `.env`
  (`VITE_FB_API_KEY`, `VITE_FB_AUTH_DOMAIN`, `VITE_FB_PROJECT_ID`, `VITE_FB_STORAGE_BUCKET`,
  `VITE_FB_SENDER_ID`, `VITE_FB_APP_ID`). Never set `VITE_FB_EMULATOR` here.
- **Build command**: `npm ci && npm run build` (this runs the tests first; a failing test stops the deploy)
- **Publish directory**: `dist`

GitHub Pages is no longer used. In GitHub → Settings → Pages, set Source to "None"
(the deploy workflow has been removed).

## 4. Allow the Render address

Firebase console → **Authentication → Settings → Authorized domains → Add domain**:
your Render address, e.g. `kadai.onrender.com`.

## 5. Load the products

Open `https://<your-render-address>/admin.html`, sign in with your email and password, then either
**Choose CSV file** (Google Sheets → File → Download → CSV) or **Load sample products**.
Check the preview, then **Import**. Use **Export CSV** any time for a backup.

## 6. Her phone

1. Open the Render address in Chrome on her phone (with internet) and sign in once with the shop
   phone's email and password. The phone remembers it.
2. Chrome menu → **Add to Home screen**.

After that it opens like an app and works without internet (the mic itself still needs
internet; typing always works). The same address and login work on any other phone or computer.
If her phone's Chrome data is cleared or she gets a new phone, sign in again. If a phone is lost,
change that account's password in the Firebase console (**Authentication → Users**).

Phones you allowed before the login came back go on working without it. admin.html lists them under
**Phones without a login**, with **Remove**.

## Developing

- `npm run dev`: without `.env` the app uses the sample products in `src/products.js`.
- `npm test`: unit tests.
- `npm run test:rules`: security-rules tests in the Firestore emulator (needs Java 21+).

## Camera (once per phone)

Open "இது என்ன?" once on wifi and tap Allow. It downloads about 27 MB, then works offline.
After the update to camera model 2 (December 2026) each phone downloads once more, and items must be taught again.
Teach it: photograph an item, tap its picture. One or two photos of each common item are enough to start.
