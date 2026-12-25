# Changelog

## Email and password instead of phone approval (2026-12-25, branch `electrical-list`)

- The shop app asks for email and password once; the phone remembers it and then opens without internet too. The same address and
  login work on any phone. No approval in admin.html any more, and no new anonymous sign-ins.
- Clear Tamil and English messages: wrong password, no internet, too many tries, email not on the shop's list.
- A phone that was waiting for approval gets the login. One that was already allowed goes on working, so no unsent bill is lost;
  admin.html shows those under "Phones without a login" and can remove them.
- `firestore.rules` is unchanged. Accounts are made in the Firebase console, and their emails go in Shop settings (SETUP.md).

## Photo credits off the shop page (2026-12-25, branch `electrical-list`)

- The "Photo credits" list and its links are gone from the shop page; the photos stay. Authors and licences are in `PHOTO-CREDITS.md`.

## Electrical items from the Pressfit catalogue (2026-12-25, branch `electrical-list`)

- The camera knows 79 more pictures: 26 are of items the shop already has, 53 of new ones. 11 new kinds in `src/types.json`
  (junction box, casing, cable clip, cable tie, indicator, plate, capacitor, door bell…).
- Items of one kind are told apart by their own catalogue picture (casing elbow or casing tee). Only its look (512 numbers) is in
  `src/vision/base.json`; the supplier's pictures are not in this public repo.
- The 53 products come in through the admin page's CSV import, with their pictures inside the product (`data:image/webp`). The
  catalogue has no prices, so they have dummy ones, marked `estimate` under "Price source" to find and replace later.
- 40 more pictures from the owner: 31 are of items already in one of the lists (taught as a second picture, never added twice), 9 are new
  products (2-pin plug, multi holder, connector, packing tape, night bulb, 2-pin socket, socket with switch, plug with cord, bed switch).
  A product can now have several camera pictures: `<id>.png`, `<id>~2.png` for `make-base.py`.
- CSV import: a row with only Product, Picture (and Size / type) gives that picture to a product already in the app and changes nothing
  else. A later sheet without pictures no longer takes them away.
- "2 pin plug" and "3 pin plug" are told apart, and the number is no longer taken for how many.
- Fixed: the 6A and 6/16A sockets had no kind, so the camera could never show them; flexible cable counted as a hose.
- When three items of one kind would fill the cards, another kind that is nearly as likely takes the third.

## Camera model 2: right answers, and "not in our shop" (2026-12-24, branch `camera-model`)

- The old model (TinyCLIP 8M) was too weak: it always showed 3 cards, so a mouse became a bulb. The new one is
  Meta's PE-Core Small (Apache 2.0, shop use allowed), 8-bit, on 256 px pictures: 23.5 MB, plus the 3.8 MB runtime.
- Something that isn't a shop item shows no cards: "இது நம்ம கடையில இல்ல · Not in our shop". "Show others" still
  gives the nearest guesses and "say its name" still teaches it.
- Tested on 124 everyday photos that were not used to set the cut-offs (never stored in the repo), with nothing taught:
  shop items right in the 3 cards 34 → 61 of 66, other things refused 0 → 57 of 58 (new model: in the built app, in Chromium).
  Weakest: loose nails (4 of 7).
- Also tried: TinyCLIP 39M and 40M (51 and 52 of 66, about 40 MB) and PE-Core Tiny (7 MB, 45 of 66; 55 at 384 px).
  PE-Core Small at 384 px got 65 of 66 but takes twice as long per photo. MobileCLIP's licence is for research only.
- Photos taught to the old model are ignored (kept in Firestore as `look`, new ones are `look2`): teach them again.
- Tests can no longer reach the real Firebase project, even with a `.env`.

## Night close, buying list, partner tag (2026-12-24)

- **Night close** ("இன்னைக்கு கணக்கு", or கணக்கு on the home page): the day's cash and UPI, what sold, and what the drawer
  should have (morning change + cash + old credit paid − money taken out). One question: does it match? If not, she enters
  what she counted and sees how much is short or extra, what to leave as change, and what to put away. A sale after
  closing opens the day again. Pure sums in `src/day.js`; a shop day starts at 4 a.m.
- **Buying list** ("10 எல்போ வாங்கணும்", "டேப் தீர்ந்துடுச்சு", or வாங்கணும் on the home page): the same `reorder` list the owner
  sees. On its page the item alone is enough, also one we don't sell yet. One button opens WhatsApp with the list written out;
  what was already sent isn't sent twice.
- **Partner tag**: on the payment page, one optional tap (or "முருகன் அனுப்பினார்") saves who sent the customer with the bill.
- Admin: Each day's account, Plumbers and electricians (sales by month, commission in %, I paid this), wholesaler's WhatsApp number.
- "எல்போ தீர்ந்துடுச்சு" now asks which size, so the wholesaler gets a usable list.
- No change to `firestore.rules`. A close is a `ledger` entry (`kind: "dayclose"`, id `close-<day>-<time>`), Undo a reversal;
  commission paid is `kind: "commission"`; a partner is a `customers` doc with `partner: true`.
- Tests: `tests/day.test.js`, `tests/buylist.test.js`, `tests/partners.test.js`, new phrases in `tests/utterances.json`.

## New look for the owner's page (2026-12-24)

- `/admin.html` says how to use it at the top. Each job is one line that opens with a tap; a yellow number means
  something waits for the owner. Everything on it does what it did before.
- Updating products is three numbered steps. The lists under "Extra" load when their line is opened.

## New look for the shop app (2026-12-24)

- For someone who has never used a phone: talk or tap a picture. Typing is a small box on the home page only.
- Speak and Photo are smaller and always at the bottom, under the thumb. While it listens, Speak fills the row
  (before, the camera button ran off the screen).
- Home is pictures with a Tamil name and price. An item's page goes top to bottom: what it is, which size, price
  and shelf, "Add to bill".
- Back is always at the top left, and the phone's own Back button does the same (`src/pages.js`).
- The bill is one line above Speak; tapping it opens the whole bill. Payment, credit name and price each fill the
  page, with nothing showing behind.
- One meaning per colour: yellow = speak, green = go on, white = look or go back, red = take back. Always a light page.

## Admin login fix (2026-12-24)

- Admin keeps its own sign-in, separate from the shop app's guest login, so an open shop tab
  can't sign the owner out of admin.html.

## Camera finder, learning, and easier selling (2026-12-24, branch `camera-finder`)

- **Camera** ("இது என்ன?"): photograph a part, tap the matching picture. Runs on the phone, free, offline
  after the first use (about 11 MB, once). It starts as a rough guess and learns from every tap. Reads barcodes too.
- **Learning**: local names, sizes, qualities and brands people ask for. ★ marks the size asked for most.
  Admin → What the app has learned (with Forget).
- **Inch and mm are one size**, from the pairs in the sheet's own PVC pipe rows: "2 inch elbow" = 63 mm. Reducers too.
- "Foot valve" / "அடி வால்வு" is a valve, not a length.
- Something we don't stock is no longer shown as another item: "not in our list, noted". Tapping the right item teaches the word.
- **Stock by voice**: "டேப் தீர்ந்துடுச்சு" → to-order list; "20 பைப் வந்துச்சு" → stock up. Both have Undo.
- **Prices**: a missing price is asked once (voice or big keys); no bill closes with a ₹0 line. Admin → Prices to confirm.
- **Metre, foot, kilo**: "அரை கிலோ ஆணி", "10 metre wire". Coils have a coil price and a metre price
  (new sheet column `metre_price`; "Metre price" in the template).
- **Advice**: the stored customer answer is shown and spoken, with at most two matching items to add.
- Admin: Asked for (weekly), To order, Prices to confirm.
- No change to `firestore.rules`. Tests: `tests/vision.test.js`, `tests/shop-day.test.js`.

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
