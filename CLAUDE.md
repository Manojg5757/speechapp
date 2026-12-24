# Kadai Voice Assistant: instructions for Claude

## What this is and who it's for
- A Tamil-first voice assistant for a small hardware shop (plumbing, electrical, hardware), installed as a PWA in Chrome on an Android phone.
- **User:** the owner's mother. She runs the shop alone, Tamil is her first language, and she is **not comfortable with technology**. She speaks to the phone to find items, bill, record credit and track stock, and the goal is to replace her paper notebook.
- **Maintainer:** the owner (her son), a solo developer. He manages products and settings through `/admin.html`.

## Read before working
- [PLAN.md](PLAN.md) is the source of truth: product rules (§3), data model (§5), speech understanding (§6), phases (§8), testing (§9), non-goals (§11) and code conventions (§12).
- [SETUP.md](SETUP.md) explains the one-time setup in Firebase, Render and on her phone. Where it differs from PLAN.md, SETUP.md is newer: sign-in is **email + password** (not Google), and hosting is **Render** (GitHub Pages is retired).
- [CHANGELOG.md](CHANGELOG.md) records what each phase delivered.

## How to work
- **Build one phase at a time, in order.** Each phase ends with: tests pass, `npm run build` works, a short CHANGELOG entry and a commit. Then **stop so the owner can test on her phone** before starting the next phase.
- Ask the owner before any decision PLAN.md marks **ASK**, and before adding a dependency (state the reason in the commit message).
- **Every bug becomes a test case.** Add real phrases to `tests/utterances.json`.
- Commands:
  - `npm run dev` runs the app (with no `.env`, it uses the sample products in `src/products.js`).
  - `npm test` runs the unit tests.
  - `npm run test:rules` runs the Firestore rules tests in the emulator (needs JDK 21+).
  - `npm run build` runs the tests and then builds.
- Code:
  - Vanilla JS modules with Vite. No framework.
  - Reuse `canon()` and the search scoring in `src/search.js`. Don't write a second normaliser.
  - `parse()` in `src/nlu/` and all money maths stay **pure** (no DOM, no Firestore) and tested.
  - Money is stored as integer rupees.
  - All UI and spoken strings go in the `LINES` table in `speak.js`, in Tamil and English.
  - Use `esc()` for any HTML built from data.
  - Write with client-generated IDs, and put related writes in one `writeBatch`.

## Product rules (every feature)
1. One screen and one big mic button. Voice comes first, tapping is the fallback, and typing is the last resort. She never sees logins, settings or forms.
2. Act, read it back and offer **Undo for 8 s**. Never ask "are you sure?". Undo writes a reversing entry; **nothing is ever deleted**.
3. Always answer out loud: a beep when listening starts, a spoken result, and a vibration on success.
4. When the app is unsure, show at most 3 big picture cards. **Never show an error message or a technical error.** Failures go to `logs` for the owner.
5. Never lose data: write locally first and sync later. The app must work offline.
6. Text is in Tamil first and English second, in large type (20px or more for body text, 40px or more for totals and shelf numbers). Touch targets are 56px or more.
7. Push-to-talk only.

## What Claude must not do
- **No LLMs or paid AI APIs.** All language understanding is rule-based code that runs on the phone.
- **No paid services.** Running cost stays ₹0 on free tiers only (Firebase Spark, so **no Cloud Functions**; scheduled jobs run on GitHub Actions cron).
- No always-on listening, no GST e-invoicing, and no user roles beyond the owner and his mother.
- Don't build the "Later" items in PLAN.md (supplier dues, WhatsApp order lists). Photo matching is built: `src/camera.js`, `src/vision/`, `src/learn.js`.
- Don't start the next phase without the owner's go-ahead.
- **Never commit secrets.** `.env` holds the Firebase config, and the repo is public. Emails live in Firestore `settings/shop`, not in code. Never set `VITE_FB_EMULATOR` on Render.
- Don't break the existing voice product finder.
