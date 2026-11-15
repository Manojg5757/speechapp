# Changelog

## No sign-in for her (2026-11-15)

- Her phone signs itself in (Firebase anonymous auth); no sign-in screen at all.
- New phones show a 4-digit code; the owner allows the phone once in admin.html → Phones.
  Rules: an allowed phone (settings/shop.allowedUids) counts like an allowed email.
- Google sign-in remains only on the admin page, for the owner.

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
