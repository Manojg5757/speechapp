# Kadai Voice Assistant — Build Plan

> **For Claude Code:** read this whole file before writing code. Build one phase at a time,
> in order. Finish each phase's acceptance checks, commit, and stop for the owner to test
> before starting the next. Ask the owner before any decision marked **ASK**.

---

## 1. Context

- **Who uses it:** the owner's mother, who runs a small hardware shop (plumbing, electrical,
  hardware) alone. Tamil is her first language. She is **not comfortable with technology**.
- **Who maintains it:** the owner (her son), a solo developer.
- **Goal:** she runs the whole day (finding items, billing, credit, stock) by **speaking to
  the phone**, without asking for help, and stops using the paper notebook within a month.
- **Hard constraints**
  - **No LLM / paid AI APIs.** All language understanding is rule-based code on the phone.
  - **₹0 running cost.** Free tiers only.
  - **Must work with weak or no internet** and never lose an entry.
  - Android phone, Chrome, installed as a PWA.

## 2. What already exists (don't break it)

Vite + vanilla JS, no framework. Current feature: voice product finder.

| File | What it does |
|---|---|
| `src/main.js` | UI: search box, mic (Web Speech API, `ta-IN` / `en-IN`, 5 alternatives), result card with shelf / box / price, variant chips, speak toggle, daily greeting |
| `src/search.js` | `canon()` normalises text (Tamil and English number words, fractions like அரை/முக்கால் → 0.5/0.75, units). Fuzzy matching (`lev`, `nameScore`), `search()`, `topScore()`, `setProducts()` |
| `src/speak.js` | Speech output (Tamil voice if available, else en-IN), `speechText()`, phrase table `LINES` |
| `src/sheet.js` | Loads products from a published Google Sheet CSV (`SHEET_CSV_URL` is currently empty), caches in localStorage |
| `src/products.js` | Sample products, categories, shelf count |
| `sheet-template/` | CSV template and column docs for the product sheet |
| `.github/workflows/deploy.yml` | Deploys `dist/` to **GitHub Pages**. The owner also mentions Render. **ASK** which host is live, and keep only one. |

**Reuse `canon()` and the search scoring.** Extend them; don't write a second normaliser.

## 3. Product rules (apply to every feature)

1. **One screen, one big mic button.** Voice first; tapping is the fallback; typing is a last resort.
   No logins, settings or forms for her. The owner manages everything through an admin page.
2. **Act, read it back, allow Undo — never ask "are you sure?".** After any action, speak a short
   confirmation and show a large **Undo / தவறு** button for 8 s. Undo writes a reversing entry
   (nothing is ever deleted).
3. **Always respond out loud.** Short beep when listening starts, spoken result, vibration
   (`navigator.vibrate`) on success.
4. **When unsure, show at most 3 big picture cards** to tap. Never show an error message.
5. **Never lose data, never show a technical error.** Write locally first and sync later.
   Failures go to a log for the owner.
6. **Learn from corrections** (see §6.6).
7. Tamil text first, English second, in large type (minimum 20px body, 40px+ for totals and
   shelf numbers). Touch targets of 56px or more.
8. Push-to-talk (tap to start, auto-stop). **No always-on listening.**

## 4. Architecture (Firebase, free Spark plan)

```
Phone (PWA)
  Mic → Web Speech API (up to 5 alternatives)
      → src/nlu/ parser (rules, runs on the phone)
      → action (bill / ledger / stock / reorder / query)
      → Firestore client SDK with persistent local cache (offline writes queue automatically)
  Service worker → app shell opens with no internet

Firebase: Auth (Google sign-in) · Firestore · Hosting (optional)

GitHub Actions (cron, free) → node script with firebase-admin
      → daily summary + reorder alerts → Telegram bot → owner's phone
```

### Why these choices
- **Firestore** handles offline persistence, sync and retries for us
  (`initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) })`).
  This replaces the hand-built outbox/IndexedDB layer.
- **Client-generated document IDs** (`doc(collection(db, "x"))`, or `crypto.randomUUID()`) make
  every write idempotent, so retries never duplicate.
- **Cloud Functions need the paid Blaze plan, so we don't use them.** Scheduled work runs as
  a **GitHub Actions cron** using a service account stored in GitHub Secrets.
- **Auth:** Google sign-in **once** on her phone (the session persists). Security rules allow only
  listed emails. No anonymous access.
- **Products:** Firestore is the single source of truth. The owner can still bulk-edit in
  Google Sheets: the admin page **imports the existing CSV format** (`sheet-template/`) and
  **exports CSV** for backup. Reuse `parseCSV` / `sheetToProducts` from `src/sheet.js`.
- **Retire "Publish to web"** for the sheet: prices, credit and minimum prices must not be public.

### Owner setup (do this before Phase 0; Claude Code should walk the owner through it)
1. Firebase console → create project → add a Web app → copy the config into `.env`
   (`VITE_FB_API_KEY`, …). `.env` must be in `.gitignore`. The web config isn't secret, but keep it out of git anyway.
2. Enable **Authentication → Google**, and **Firestore** (production mode, region `asia-south1`).
3. Create a **service account key** for the GitHub Action → GitHub repo Secrets: `FB_SERVICE_ACCOUNT`.
4. Create a Telegram bot with @BotFather → Secrets: `TG_BOT_TOKEN`, `TG_CHAT_ID`.
5. **Never paste keys into chat or commit them.**

## 5. Data model (Firestore)

```
settings/shop          { shopName, upiId, upiName, allowedEmails[], shelves, createdAt }

products/{productId}   { name, ta[], aliases[], cat, img, sellCount, updatedAt,
                         variants: [{ id, label, ta[], aliases[], shelf, box,
                                      price, contractorPrice?, minPrice?, unit, img?, color? }] }

stock/{variantId}      { productId, qty, minQty, updatedAt }        // updated with increment()

customers/{id}         { name, nameTa?, aliases[], phone?, kind: "walkin"|"contractor",
                         balance, lastAt }                           // balance via increment()

ledger/{id}            { customerId, kind: "credit"|"payment"|"reversal", amount,
                         billId?, note?, at, reversedId? }

bills/{id}             { items: [{ variantId, productId, name, label, qty, unitPrice, amount }],
                         total, priceMode: "walkin"|"contractor", payMode: "cash"|"upi"|"credit",
                         customerId?, status: "closed"|"void", at }

stockMoves/{id}        { variantId, delta, reason: "sale"|"arrival"|"adjust"|"undo", refId, at }

reorder/{variantId}    { name, label, source: "auto"|"voice", requestedAt, done: false, notified: false }

misses/{id}            { text, alts[], lang, intentGuess?, at }      // phrases the app didn't understand

aliases/{phraseKey}    { phrase, type: "product"|"customer", targetId, variantId?, count, lastAt }

logs/{id}              { level, msg, stack?, at, appVersion }
```

- **Closing a bill** is one `writeBatch`: the bill + `stock` decrements + `stockMoves` + (if credit)
  a `ledger` entry + `customers.balance` increment + `products.sellCount` increment.
- **Undo** writes the reverse batch (`status: "void"`, positive stock moves, `ledger` reversal).
- Balances use `increment()`, so offline writes from one device still add up correctly.
- **Security rules:** read/write only if `request.auth.token.email in get(/settings/shop).allowedEmails`.
  The owner's email is the admin and can access `/admin.html`. Add rules tests using the emulator.

## 6. Understanding speech without an LLM — `src/nlu/`

Pipeline: **recognise → normalise → classify intent → extract slots → score → act / ask / log.**

### 6.1 Modules
```
src/nlu/normalize.js   wraps/extends canon(): script unification, Tamil numbers, sizes, units
src/nlu/numbers.js     Tamil + English number words incl. compounds → integers
src/nlu/intents.js     keyword tables + priority order
src/nlu/slots.js       product/variant, qty, amount, customer name
src/nlu/parse.js       parse(alternatives[], context) → { intent, slots, score, alternatives }
src/nlu/learn.js       alias lookup + recording corrections
```
`parse()` must be a **pure function** (data passed in, no DOM, no Firestore) so it can be unit-tested.

### 6.2 Normalisation
- Lowercase, NFC, strip punctuation. Map common Tamil-script ⇄ Latin spellings to one key
  (`ரெண்டு / rendu → 2`, `கடன் / kadan → kadan`). Keep this as a data table in `normalize.js`.
- **Numbers** (the recogniser often already outputs digits, so handle both):
  onnu/ஒண்ணு 1, rendu 2, moonu 3, naalu 4, anju 5, aaru 6, ezhu 7, ettu 8, onbathu 9, pathu 10,
  irupathu 20, muppathu 30, naapathu 40, aimbathu 50, nooru 100, irunooru 200, munnooru 300,
  naanooru 400, ainooru 500, aranooru 600, ezhunooru 700, ennooru 800, thollaayiram 900,
  aayiram 1000, rendaayiram 2000 … Compounds: "irunooru aimbathu" → 250,
  "aayirathu anjooru" → 1500. English: "two fifty" → 250 **only in amount context**.
- **Sizes:** already handled by `canon()` (அரை → 0.5, முக்கால் → 0.75, கால் → 0.25, "one inch").
  Make sure "arai inch" in Latin script works too.
- **Units:** meter, adi/feet, kilo, packet, roll, dozen (×12), box.

### 6.3 Intents (check in this order; first match wins)

| Intent | Trigger words (Tamil script + Latin) | Example |
|---|---|---|
| `undo` | தவறு, தப்பு, வேண்டாம், cancel, undo | "தப்பு" |
| `closeBill` | பில் முடி, அவ்வளவுதான், போதும், total, மொத்தம் | "அவ்வளவுதான்" |
| `credit` | கடன், பாக்கி எழுது, kadan, baaki, ezhuthu | "முருகன் 250 கடன்" |
| `payment` | குடுத்தாங்க, கொடுத்தார், கட்டினார், வரவு, kuduthaar, kattinaar, paid | "முருகன் 200 குடுத்தார்" |
| `balance` | எவ்வளவு, பாக்கி எவ்வளவு, evlo, balance | "முருகன் எவ்வளவு?" |
| `outOfStock` | தீர்ந்துடுச்சு, தீர்ந்துவிட்டது, முடிஞ்சிடுச்சு, இல்லை (+ product), theernthuduchu | "டேப் தீர்ந்துடுச்சு" |
| `arrival` | வந்துச்சு, வந்தது (+ number + product), vanthuchu | "பைப் 20 வந்துச்சு" |
| `summary` | இன்னைக்கு கணக்கு, today, kanakku | "இன்னைக்கு கணக்கு" |
| `contractorMode` | contractor, கான்ட்ராக்டர் | "contractor பில்" |
| `addToBill` | number + product (bill mode, or no other intent) | "ரெண்டு அரை இஞ்ச் எல்போ" |
| `find` | product only, no number (today's behaviour) | "எல்போ" |

- Multiple items in one sentence: split on "and", "um"/"உம்" suffix, "அப்புறம்", ",":
  "ரெண்டு எல்போ, ஒரு டேப்" → 2 items.
- **Ambiguous:** a known customer name + amount with no keyword → show two big buttons
  "கடன் · Credit" / "வரவு · Payment".

### 6.4 Slots
- **Product + variant:** existing `search()` + `aliases` table, boosted by `sellCount`.
- **Qty:** number next to the product; default 1. A size number ("1 inch") is not a qty.
- **Amount:** the remaining number for credit/payment.
- **Customer:** fuzzy-match against `customers` names and aliases (reuse `lev`). Unknown name →
  "புது பெயர்: முருகன்? · New name?" with one big ✓ button (the only confirmation in the app).

### 6.5 Scoring
Run `parse()` on **every** recogniser alternative; keep the highest score.
- `score ≥ 0.8` → act + speak + Undo.
- `0.5–0.8` → show top 3 picture cards; tapping one acts and **records an alias**.
- `< 0.5` → speak "புரியலை, மறுபடி சொல்லுங்க", save to `misses`, offer the keyboard.
Thresholds are constants in `parse.js`; tune them using the test set.

### 6.6 Learning loop
- When she picks a card after a medium/low score, upsert `aliases/{phraseKey}` → target
  (`count++`). Next time, an alias hit adds a large score boost.
- `sellCount` breaks ties between close matches.
- The admin page lists `misses` (most frequent first) with a one-click "map to product /
  customer", which creates an alias.

## 7. UI changes

- **Home:** unchanged finder, plus a **bill tray** that slides up from the bottom when the first
  item is added: picture, name + size, qty with big − / + buttons, amount, and a large **total**.
- **Close bill:** "முடி" → three huge buttons **பணம் Cash / UPI / கடன் Credit**. Credit asks
  "யார் பெயர்?" and listens. UPI shows a QR code from `upi://pay?pa={upiId}&pn={upiName}&am={total}`
  (QR generated locally, no network).
- **Share bill / reminder:** `https://wa.me/{phone}?text=...` with a pre-filled Tamil message
  and the UPI link. Free; no WhatsApp API.
- **Contractor mode:** a coloured banner when active; prices come from `contractorPrice`.
- **Minimum price:** shown only on long-press of the price (for bargaining).
- **Repeat button:** says the last answer again.
- **Offline indicator:** a small dot only (green / grey). Never a popup.
- **`/admin.html` (owner only):** product CSV import/export, stock and min levels, customers,
  misses → alias mapping, settings (UPI ID, shop name), logs.

## 8. Phases

Each phase ends with: tests pass, `npm run build` works, a short CHANGELOG entry, a commit,
then **stop for the owner to test on her phone**.

### Phase 0 — Foundations (2–3 days)
- [x] Add `firebase`; `src/db.js` with config from `.env`, persistent local cache, Google sign-in
      once (remember the session), allowed-email rules + emulator rules tests.
- [x] Move product loading to Firestore; admin CSV import using the existing `sheet.js` parser;
      keep `products.js` sample data for local dev.
- [x] PWA: `manifest.webmanifest` (Tamil name, icons), service worker caching the app shell
      (`vite-plugin-pwa` or a small hand-written SW).
- [x] Global error handler → `logs`. Offline dot.
- [x] Add Vitest; move `canon` tests in; CI runs tests before deploy.
- [x] Hosting decision: **Render Static Site** (decided 2026-11-15). GitHub Pages workflow removed.
- **Done when:** the app opens in airplane mode, products load from Firestore, the finder works
  exactly as before, and the rules tests pass.

### Phase 1 — Voice bill (1 week)
- [x] `src/nlu/` with `addToBill`, `closeBill`, `undo`, `find`, multi-item splitting, Tamil numbers.
- [x] `tests/utterances.json` golden set (start with 60+ cases; see §9) + `tests/nlu.test.js`.
- [x] Bill tray UI, spoken running total ("மொத்தம் ₹52"), Undo, cash/UPI/credit close (credit
      customer can be a stub until Phase 2), batch write, stock decrement.
- [x] Optional WhatsApp bill share.
- **Done when:** "ரெண்டு அரை இஞ்ச் எல்போ, ஒரு டேப்" makes a 2-line bill with the right total
  in one go; Undo removes the last line; a bill closed offline syncs once back online.

### Phase 2 — Kadan (credit) book (1 week)
- [ ] `credit`, `payment`, `balance` intents; customers with fuzzy names; new-name confirm.
- [ ] Balance spoken in Tamil; customer card with dated history (big text).
- [ ] WhatsApp reminder with amount + UPI link.
- [ ] Contractor flag on customers + contractor price mode.
- **Done when:** "முருகன் 250 கடன்" → "முருகன் கடன் ₹250, மொத்தம் பாக்கி ₹…"; "முருகன் எவ்வளவு?"
  reads the balance; Undo reverses the entry and the balance.

### Phase 3 — Stock (4–5 days)
- [ ] Each sale decrements stock; `arrival` increments it; admin can set `minQty`.
- [ ] Below `minQty` → `reorder` doc (auto); `outOfStock` intent → `reorder` doc (voice).
- [x] Buying list page: add by voice, quantities, one button to WhatsApp (Dec 2026).
- **Done when:** selling past the minimum adds the item to the reorder list automatically.

### Phase 4 — Owner notifications & day summary (2 days)
- [ ] `scripts/daily-summary.mjs` (firebase-admin): today's sales total, cash/UPI/credit split,
      credit given, payments received, top items, pending reorders → Telegram.
- [ ] `.github/workflows/daily-summary.yml` cron `30 15 * * *` (21:00 IST) +
      `workflow_dispatch`. A second job runs hourly during shop hours and sends any new
      reorders with `notified: false`, then sets them to true. GitHub cron can run a few minutes late; that's fine.
- [x] She hears and sees the same numbers in the app: the night close, `src/day.js` (Dec 2026).
- **Done when:** the owner gets a correct Telegram summary at night.

### Phase 5 — Learning & polish (3 days)
- [ ] Alias recording from card picks, alias boost, `sellCount` ranking.
- [ ] Admin misses → alias mapping screen.
- [ ] Metrics in admin: first-try success %, Undo rate, misses/day (from the logs).
- **Done when:** a phrase she corrected once is understood directly the next time.

### Later (don't build yet)
Supplier dues book, WhatsApp order list → picking list. (Photo-based part matching: built, Dec 2026.)

## 9. Testing

- **Golden utterances** `tests/utterances.json`: `{ "say": "...", "lang": "ta-IN", "expect": { intent, items/customer/amount } }`.
  Include Tamil script, Latin script, digit forms, noise words (சரி, அம்மா, ok), and
  multi-item sentences. The owner adds real phrases she says. **Every bug becomes a test case.**
- Unit tests for numbers (compounds), sizes, intent priority and ambiguity handling.
- Firestore rules tests with the emulator.
- Manual check on her actual phone before each phase is called done: airplane mode, noisy shop, Tamil voice output.
- **Rollout:** for the first week of Phases 1 and 2 she keeps the paper notebook too; the owner
  compares them each night. The notebook goes only when they match.

## 10. Risks

| Risk | Mitigation |
|---|---|
| Web Speech recognition usually needs internet | Writes still work offline; keyboard mic fallback; check whether Gboard offline Tamil voice typing is available on her phone |
| Shop noise | Push-to-talk, 5 alternatives, picture-card fallback |
| Wrong entry | Undo + reversing entries; dated history; admin can fix it |
| Phone lost | Firestore is the master copy; sign in on a new phone and everything comes back |
| Data exposure | Email allowlist rules, no published CSV, secrets only in `.env` / GitHub Secrets |
| Free-tier limits | Spark has daily read/write quotas far above one shop's use; avoid listeners on large collections, query by date |
| Owner has little time | Small modules, no framework, tests guard the parser, admin page instead of code edits |

## 11. Non-goals
No LLM calls. No GST e-invoicing here (the owner has a separate GST billing site).
No multi-user roles beyond owner/mother. No always-on listening. No paid services.

## 12. Code conventions
- Vanilla JS modules, keep the existing style (small functions, `esc()` for any HTML from data).
- All UI and spoken strings live in one table (extend `LINES` in `speak.js`), Tamil + English.
- `parse()` and all money maths are pure and tested. Money is stored as integer rupees.
- No new dependency without a reason in the commit message.
