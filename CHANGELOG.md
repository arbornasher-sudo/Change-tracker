# Changelog

The version is set in `package.json` and shown at the bottom of the **Backup** window.

## Unreleased

### Added

- **Images** opens a panel with the current patient's images beside a rounds note. Add them with a file, the camera, paste or drag and drop. They stay with the patient from day to day and through a bed change, and open full screen. They are never part of the note, print, copies, downloads, exports or AI requests. Backups include them unless you clear **Include images**.
- **Consult** marks a patient as a consult in **Patient list** or the rounding bar. The sidebar, **Patient list** and the rounding bar show the word, and **Patient list** has a **Consults** filter.
- A checkbox for each patient, in the sidebar and in **Patient list**, to track which attestations are done in Epic.
- A bar above a rounds note offers **Copy for today** when the note was last changed on an earlier day, also when the day changes while Folio stays open. **Not now** puts it off for that note for the day. Nothing is copied until you choose it.
- **Seen, next** in the rounding bar marks the patient on screen as seen and brings the next unseen one in one tap. One Undo takes the mark back.
- **Task center** has two more views. **Carried 3+ days** lists sections brought forward three or more days ago that still wait for review. **Repeated text** lists a block of text that appears word for word under two or more patients, and opens either copy. While rounding, amber lines lead to both from the patient on screen.
- The **Handoff sheet**, **Condensed PDF** and **Export formatted text** windows name the kinds of direct identifiers found in the text on screen, such as a phone number or a birth date, before you copy, print or download. The check runs on the device and never shows the matching text.
- The **Backup** window shows how much storage is in use and available, whether the browser may clear it to save space, and when the last backup was made, whether it left images out, and how many documents and images changed since.
- The hosted copy can be added to an iPad home screen from Safari and then opens full screen with its own icon. The local file is unchanged.
- Unit tests for the modules that need no page, run by `npm test` with Node's own test runner and no new dependency. A test holds every field a backup must carry.
- The test suite can run one browser or a few scenarios by name, goes on after a failure and lists every failed scenario. GitHub Actions runs Chromium and WebKit in parallel.

### Fixed

- **Resume rounding** is still there after you open another document and come back.
- Typing `- `, `* `, `> ` or `# ` at the start of a line in a rounds note stays as typed, like a pasted dash. A test now holds this, since it depends on the insertion-time mark.

### Project

- The browser suite reads the Word file it exports with `defusedxml`, which refuses entity declarations. It is pinned in `requirements-dev.txt` as a second dev dependency.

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
