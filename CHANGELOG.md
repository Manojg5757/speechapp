# Changelog

## Import the shop's product list (2026-12-18, branch `sheet-import-shop-list`)

- The admin CSV import reads the shop's own product list sheet (one row per item) as well as
  the template. Sizes of one item are grouped into one product, so "pipe 1 inch" or
  "elbow 75" picks the size. Every column is kept in Firestore and in Export CSV
  (min price, SKU, brand, customer answer, popularity, price source, spec, subcategory, stock qty).
- Items with no picture get a built-in drawing from their name or subcategory (pipe, elbow, valve, coil, MCB…),
  so her cards aren't blank. A `picture` column in the sheet overrides it.
- Empty shelf or box no longer shows or says "undefined": the card shows "—" and the voice skips it.
- No login screen on the shop phones. Each phone signs in quietly (Firebase anonymous sign-in)
  and asks once; the owner approves it in admin.html → **Phones**. Unapproved ids still can't
  read or write anything. admin.html keeps the owner's email + password. Needs the new
  `firestore.rules` published and **Anonymous** sign-in turned on (SETUP.md).
- Tests: `tests/shoplist.test.js`, `tests/phone.test.js`, new cases in `tests/rules.test.js`.

## Phase 1: Voice bill, plus the credit book (2026-11-15)

- **Speech understanding** (`src/nlu/`, rules only, runs on the phone): Tamil, Tamil-in-English
  and English numbers ("இருநூத்தி ஐம்பது" = 250), several items in one sentence, undo, close bill,
  pay mode, credit, payment, balance. Every recogniser guess is tried; the best one wins.
  80 golden phrases in `tests/utterances.json`.
- **Bill tray**: say "ரெண்டு அரை இஞ்ச் எல்போ" → added, total spoken. − / + per line. If the size
  isn't said, the card shows the sizes to tap. "+ Add to bill" button on every card.
- **Close**: "அவ்வளவுதான்" → Cash / UPI / Credit. UPI shows a QR made on the phone (needs the UPI
  ID in admin). Credit asks the name (voice, typing or recent names); a new name needs one tap.
- **Credit book by voice**: "முருகன் 250 கடன்", "முருகன் 200 குடுத்தார்", "முருகன் எவ்வளவு?",
  "முருகன் 250" → two buttons. Names match across Tamil and English letters.
- **Undo** for 8 s after every action, or say "தப்பு". Nothing is deleted: a sale is voided and
  stock and credit are reversed; the items come back to the tray.
- Each sale is one batch: bill, stock down, stock moves, sell counts, credit and balance.
  Works offline (saved on the phone, sent later). The open bill survives a reload.
- Beep and buzz when the mic starts listening; buzz when something is added.
- Phrases not understood are saved (`misses`); admin lists them by frequency.
- Admin: shop settings (UPI ID, name, allowed emails), customers with balances.


## Email + password sign-in (2026-11-15)

- Sign-in is email + password on both the app and admin.html (accounts made in the
  Firebase console). Typed once per phone; the phone remembers it.
- Rules accept password accounts on the allowed list (they aren't "verified" by email).
- The short-lived anonymous / phone-code approval is removed.

## Phase 0: Foundations (2026-11-15)

- **Firebase**: products now come from Firestore, with an offline copy on the phone.
  Google sign-in once per phone. Security rules let only the emails in `settings/shop`
  in; money and stock records can't be deleted. Rules are tested in the emulator.
- **Admin page** (`admin.html`, owner only): import the product CSV with a preview
  (new / changed / unchanged / not in file), export CSV backup, load sample products,
  read error logs.
- **Works offline**: installable app (manifest, icon) and a service worker that keeps the
  app, photos and font on the phone. A small dot shows online (green) / offline (grey).
- **Errors** go quietly to `logs` in Firestore (queued while offline); she never sees them.
- **Tests**: Vitest for `canon()`, the finder, the Firestore/CSV conversions; the finder
  gives the same answers as before. `npm run build` runs the tests first.
- **Hosting**: Render only. The GitHub Pages workflow is replaced by a test-only CI.
- The Google Sheet "Publish to web" loader is removed (prices must not be public).
