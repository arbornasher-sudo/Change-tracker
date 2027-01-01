# Release checklist

Use fictional text only. A release needs every item below, including the ones a person has to do.

## Automated

1. Set the version with `npm version <version> --no-git-tag-version` and add it to `CHANGELOG.md`.
2. Run `npm ci` and `npm audit`.
3. Run `npm run release:check`. It runs the unit tests, every browser scenario in both browsers, exports, and opens the exported file offline in clean profiles.
4. Open `exports/Folio.html` in a clean browser profile.
5. Check that `git diff --exit-code index.html` is clean after the build is committed.

## By hand

[PROGRESS.md](../PROGRESS.md) has detailed steps for the iPad.

These cannot be checked by the test suite.

- [ ] **iPad, Safari:** type, round through a list, dictate from the hosted address, then print the condensed PDF and check its margins.
- [ ] **iPad, home screen:** open the hosted address in Safari, use **Add to Home Screen**, then open Folio from the home screen. It opens without Safari's bars, under its own name and icon, with the same notes.
- [ ] **Windows, Edge or Chrome:** paste a list copied from Word, save an encrypted backup and restore it in another browser.
- [ ] **Mac, Safari:** open `Folio.html` as a file, then type, reload and confirm the text is still there.
- [ ] **AI skills:** send one fictional note with a real key to Claude and one to OpenAI. The suite uses intercepted replies, so only this shows that the services still accept the requests.
- [ ] **Dictation:** record and transcribe one fictional sentence with a real OpenAI key.
- [ ] **Screen reader:** with VoiceOver, move through the patient list and start rounding.
- [ ] **Update:** open the new build where the previous version has notes, and confirm that they are all there.

## Before clinical use

Folio stores notes without encryption and is meant for de-identified text only. Use with real patient information needs approval from your institution's privacy and security teams. Nothing in this checklist replaces that.

## If a release is bad

Notes stay in the browser, not in the app file. Redeploy the previous build at the same address and the notes open as before. Download a backup first. Never clear browser storage to fix a problem.
