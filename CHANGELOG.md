# Changelog

The version is set in `package.json` and shown at the bottom of the **Backup** window.

## Unreleased

### Added

- A checkbox for each patient, in the sidebar and in **Patient list**, to track which attestations are done in Epic.

### Fixed

- **Resume rounding** is still there after you open another document and come back.

## 1.0.0-rc.1 (2026-12-31)

First release candidate. See [docs/RELEASE.md](docs/RELEASE.md) for the checks that remain before 1.0.0.

### Fixed

- Text is now stored before the page is redrawn. Previously, a display fault while typing could leave new text unsaved while the status still read **Saved locally**.
- One unreadable document or library entry no longer blocks a whole backup. Folio restores the rest and says how many it could not read.
- Playback of a dictation now stops when the **Recordings** window closes or the recording is deleted.
- Closed tabs with different drafts, **Keep both**, roster transfers and downloaded checkboxes are handled safely. [PROGRESS.md](PROGRESS.md) has the details.
- **Download backup** says when it leaves out a document that this browser holds but cannot read.
- Typing with **History** open no longer slows down in documents with thousands of versions.
- The rounding buttons stay on two rows on small phones and with wide fonts.
- Cmd/Ctrl + S no longer opens the browser's own Save window while a Folio window is open.

### Added

- Password-protected `.folio` backups, Find in note, and **Insert snippet** with a preview.

### Changed

- Shortcut hints show Ctrl on Windows and Linux and ⌘ on Apple devices.
- The text style control names the current style for screen readers and voice control. The search shortcut hint has more contrast.
- Backup files record the Folio version that made them. Older copies of Folio ignore it.

### Project

- GitHub Actions runs the release checks in Chromium and WebKit and checks that `index.html` matches its sources.
- The hosted copy refuses to be framed by other sites and limits browser permissions to the microphone.
- The source ZIP includes the decision records, and the export stops if a source file is missing from it.
