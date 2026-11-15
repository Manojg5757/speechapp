# Changelog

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
