# Folio contributor guide for AI tools and developers

Folio is a browser-only editor for personal writing and Neuro ICU rounds. Work from the extracted folder containing `package.json`. Read [README.md](README.md) for the user workflow and a fictional paste example. The application must remain usable offline from a local HTML file. AI skills, which include Condense, and transcribing a dictation are the only features that use the network.

## First run

Open `index.html` directly for a baseline. Use a fresh test browser profile. Opening a copy at a different path can produce a separate workspace.

For development, use Node.js with npm, Python 3.10+ and Python Playwright. The release checks ran with Node 24, npm 11, Python 3.12 and Playwright 1.58. Run these commands from the project root in a macOS or Linux shell. Dependency installation may require network access.

```sh
npm ci
python3 -m venv .venv
source .venv/bin/activate
python3 -m pip install -r requirements-dev.txt
python3 -m playwright install chromium webkit
npm test
```

On a minimal Linux runner, Playwright may also need system libraries. Use a runner with those libraries installed or provision them through its approved setup. On Windows, use the virtual environment's Python executable with `npm run build`, then `python test_editor.py` and `python export.py` if `python3` is unavailable.

| Task | Command | Result |
| --- | --- | --- |
| Rebuild after any source change | `npm run build` | Replaces generated `index.html` |
| Run the complete suite | `npm test` | Runs the unit tests, rebuilds, then runs forty scenarios in each of Chromium and WebKit |
| Run the unit tests alone | `npm run test:unit` | Node's own test runner over the modules that need no page, in `tests/node/`. No browser and no new dependency |
| Test an already built file | `python3 test_editor.py` | Uses the adjacent `index.html` and prints its temporary artifacts directory. Add `chromium` or `webkit` to run one browser. The two can run at the same time. Name scenarios to run only those, as in `python3 test_editor.py webkit saving carried`. The suite goes on after a failure and names every failed scenario at the end. |
| Verify handoff files | `python3 verify_export.py` after export | Checks packaged source and offline editing in two clean browser profiles |
| Produce handoff files | `npm run export` | Rebuilds and writes `exports/Folio.html` and `exports/Folio-source.zip` |

The export command does not run the tests. Run them separately. The standalone file appends third-party notices to the generated app. The ZIP supplies those notices in a text file. If a source or fixture is added, update the explicit file list in `export.py`. The export stops if an imported source is missing from it.

The unit tests in `tests/node/` import the page-free modules directly and build notes with the editor's schema from `helpers.js`. A module that needs `document` when it loads cannot be tested there, which is why `formatted.js` is not. Keep a constant that both a page module and a guardrail need in a page-free module, as `intervalKey` lives in `ai-agent.js`.

## Find the owning code

| File | Start here for |
| --- | --- |
| `page.html` | App shell, accessible labels, sidebar, dialogs and form templates |
| `appearance.js` | Screen preferences, live preview and reset |
| `editor.css` | Shared colors, editor and section styling, responsive layouts and print rules |
| `editor.js` | Tiptap setup, document state, storage, history, navigation, toolbar, actions, assignment, comments and static HTML export |
| `rounds-paste.js` | Clipboard normalization, room and section parsing, roster matching, saved-note recognition and room comparison |
| `tidy.js` | Typed bullets, checkboxes and problem lines as real formatting. A dash stays text |
| `add-patients.js` | **Check patients** form for lines that may start a patient |
| `compare.js` | Outline of a note with word positions, line and word comparison, patient pairing (`pairNotes()`), match suggestions for a new list |
| `compare-view.js` | Read-only view of a comparison: marks on the newer note, match prompts and patients missing from it |
| `condensed.js` | Condensed pages: clean blocks from the note, column filling, splitting, and the check that no text is missing |
| `condensed-view.js` | Shared controls and the basic picker used by formatted export and AI |
| `export-view.js` | Condensed PDF and handoff dialogs, selection and overrides, page preview and print lifecycle |
| `export-options.js` | Validated local layout settings, presets and migration of legacy PDF settings |
| `handoff.js` | Open items, handoff rows and cards, table pagination and clipboard verification |
| `formatted.js` | Formatted export: the note as blocks of styled text, the rules for joining lines, and the check against the note |
| `formatted-files.js` | HTML, RTF, Word and plain text writers. Each reads its own output back |
| `formatted-view.js` | Formatted export dialog: patient choice, preview, copy and downloads |
| `ai-notes.js` | AI skills: a patient's note as labelled text, its recent changes, the value check, bold text, and the replacement |
| `ai-agent.js` | AI guardrails: offline token/budget estimates, expanded local privacy hints, circuit-breaker rules, bounded refinement payloads and redacted run log |
| `ai-service.js` | Built-in tasks, the rules put before a saved skill (`skillTask()`), both reply shapes, services and models, timeouts, `Retry-After` parsing, usage telemetry, requests, bounded refinement, reading replies and error messages |
| `ai-view.js` | AI request scope, request budget cap, provider settings, exact text preview, batch stop/resume, redacted run log and local review entry points |
| `ai-review.js` | Section drafts, local checks, bounded 1-pass reflection, token/pass telemetry, final preview, copy and replacement controls |
| `ai-text-review.js` | New text from a skill: editing, the value check, copy and insert |
| `skills.js` | Saved skills: validation, storage, merging from a backup and reading a `SKILL.md` |
| `skills-view.js` | **Skills** tab of Templates & snippets: list, form and import |
| `audio-store.js` | Recordings in their own IndexedDB database, `folio-audio`, written in parts |
| `audio-notes.js` | Microphone recorder: permission, one tab at a time, the 10 minute limit, storage failures and recovery after a reload |
| `audio-view.js` | Recording bar and **Recordings** window: transcribing, sorting into sections, insert and deletion |
| `patient-images.js` | Patient image rules that need no page: sizes, which patients the notes name, and reading and writing backup entries |
| `image-store.js` | Patient images in their own IndexedDB database, `folio-images` |
| `image-file.js` | A file as a reduced JPEG, and stored bytes drawn on a canvas |
| `images-view.js` | **Images** panel, full-screen viewer, adding, moving, deleting, and images in backups |
| `patient-list.js` | Patient context in the header, filters, keyboard navigation and section links |
| `rounding.js` | Carried-forward and seen status, one-patient view, its line of blank sections and its edit guard |
| `duplicates.js` | Blocks of 40 characters or more that appear word for word under two or more patients |
| `workspace.js` | Compact version history, backup validation and merging |
| `snippets.js` | Explicit reusable text, preview, safe inline insertion and Personal documents |
| `find.js` | In-note search, scope, editor decorations and keyboard navigation |
| `backup.js` | Password-protected workspace files, versioned header and Web Crypto operations |
| `storage.js` | IndexedDB saving, drafts, the move from localStorage, tab conflicts and backup reminders |
| `samples.js` | Fictional starter content, section order, blank patient template, initial document shape |
| `timed-edits.js` | Insertion timestamps, style cutoff, hover and tap hints |
| `annotations.js` | Comment and room-link marks, range collection, room badges and clipboard filtering |
| `build.js` | esbuild entry point and CSS/JS injection into the shell |
| `test_editor.py` | Browser regressions, synthetic clipboard input, storage migration fixture and screenshots |
| `tests/node/` | Unit tests for the modules that need no page. `helpers.js` builds notes with the editor's schema, and `workspace.test.js` holds every field a backup must carry |
| `manifest.webmanifest`, `make_icons.py` | Let the hosted copy be added to a home screen. The script draws the three icons from the brand mark in `page.html` |
| `vercel.json` | Hosted build: rebuilds, then copies the standalone file, manifest and icons into `dist/` |
| `.superdesign/design-system.md` | Visual direction. Use the current CSS for exact values. |

Edit the source files. A rebuild overwrites any direct changes to `index.html`. Keep runtime dependencies bundled, use Lucide icons already installed and preserve the content security policy in `page.html`. Keep `package.json` and `package-lock.json` in sync.

## Data and editing invariants

**Persistence and recovery.** `storage.js` keeps one record per document in the IndexedDB database `folio`: `docs`, `heads` (revision and order) and `meta`. A document has `id`, `folder`, `created`, `rounds` and newest-first `versions`. It can also carry `timed`, `roomsScanned` and `trashed`. Each version has `title` and a millisecond `at`, with optional `location` and `label`. The current version (`versions[0]`) always holds full serialized editor `html`. `packHistory()` replaces the `html` of older versions with `parts`, indexes into the document's `pool` of unique blocks. Read any version through `htmlOf(doc, version)`. Pool entries are append-only, since every older version depends on their positions. The active timed style lives on the document. Comments and room links live in version HTML.

- `showPage()` creates the editor for a version. Keep historical previews read-only. `record()` groups typing bursts. `restore()` adds a version and preserves subsequent edits in History.
- `record()` stores the text before it draws anything. Keep it that way: a fault in the display must never leave text unsaved while the status reads **Saved locally**.
- Call `save(doc)` after changing a document. It returns before the save finishes, so use `await saved(doc)` before claiming success. **Saved locally** must only follow a committed transaction.
- Typing also writes a `folio.draft.*` localStorage entry, removed once the save is confirmed. It holds every version not stored yet, so a saved version is not lost when typing goes on. At launch a draft from a closed tab continues its version, or becomes a separate document if the note has changed since.
- A save checks the document's revision in the same transaction. Never overwrite a document whose revision is unknown to this tab. `adopt()` shows other tabs' saves and refuses while a dialog, preview or comparison is open.
- The old `folio.workspace.1` value is copied and compared in one transaction, and never changed. Only the user removes it, after a backup. Never clear storage as a migration strategy. Exercise upgrades on synthetic old workspaces, retaining the original version.
- After a move, never fall back to the old value: it would show stale notes as current. Browsers without IndexedDB stay on it, and `store.limited` is true.
- Both backup formats go through the same `readBackup()` validation. Encrypted v1 fixes PBKDF2-SHA-256 at 600,000 iterations and AES-256-GCM with a fresh salt and IV. Never persist passwords or downgrade a failed encrypted download to a plain one. Use `restoreMissing()` for atomic, insert-only imports.
- The **Backup** window reads its figures from `navigator.storage.estimate()` and `persisted()`, through `storageText()` and `backupLine()` in `storage.js`. It measures nothing itself and says so when the browser cannot report. The last-backup time is this browser's own, so a backup made elsewhere does not count. `backedUp()` also keeps the ID and patient ID of each image in the backup, or null for a backup without images, and `changedImages()` counts what was added, moved or deleted since.
- `readBackup()` treats a backup file as untrusted and copies known fields only. It skips an entry it cannot read and counts it in `unreadable`, and the count is always shown. Add any new document field there. `mergeDocs()` must never replace a local document.
- Use ProseMirror transactions for content changes. Preserve selection across toolbar and dialog actions, keep a user action undoable in one step and check redo. Document positions are transient. Recalculate them after sorting or replacing text.

**Patient boundaries.** `pasteRounds()` calls `parseRounds()`. A recognized list appends outside the current note unless replacing the whole editor. Section-only pastes can insert at the caret in rounds. Unrecognized content falls through to normal editing. `recognizeSavedRooms()` handles the one-time upgrade guarded by `roomsScanned`.

- Four-digit rooms and H22/G20 codes followed by a surname are important inputs. Cover tabs, single spaces, split lines, lists, tables, measurements and ordinary prose. Never infer that a repeated room number identifies the same person.
- A line that may start a patient is a question, never a silent choice. `likelyPatient()` only adds to `check` in the result of `parseRounds()`, and `settleRounds()` applies the answers. Section names in `pasted` apply to pasted lists only, since `section()` also reads saved headings, AI text and exports.
- Tidy formatting must keep every word, comment, room link, insertion time and carried-forward label. It never moves text to another section of a note that has headings.
- The patient heading is an H1 with `data-band="patient"`. Numeric H2 bands map to the ordered `sections` array. Dispo and review flags use special bands. Keep prior band meanings stable when extending this list.
- `patients()` sorts the physical ranges from `roomRanges()` in `rounding.js` for navigation. `orderRooms()` moves the whole range including subsections. Keep preamble text and numeric order such as H22-2 before H22-10. Test removal with a repeated bed and check the neighboring note.

- Carried-forward and seen status are millisecond attributes (`data-carried`, `data-seen`) on headings and dispo lines, so they follow sorting, undo, History and backups. Strip them on copy, paste and download. An edit clears `carried` in the same undo step. Formatting, sorting and heading edits do not.
- `attestBox()` stores a tick in the patient heading's `data-attested` as the bed and issue it was made on. `roomRanges()` counts it only while that text still matches, so a tick cannot pass to another patient. `carryForward()` clears it for a new day. Strip it on copy, paste and download, like seen status.
- `consult` (`data-consult`) is a true or false attribute on the patient heading. Each change is one undo step. `carryForward()` keeps it, and copy, paste and download strip it. Show it as the word **Consult**, never as a color alone.
- A patient image belongs to a heading's `patientId`, never to a bed, and every note with that ID shows the same set. `add()` settles the patient before it waits for anything, so a slow file cannot reach another patient. If two headings in a note share an ID that has images, show neither and ask. Never guess.
- Keep image data out of the note HTML, print, copy, download, exports, AI requests, preferences and logs. Never raise the version of the `folio` database for images. Draw them on canvases, and never add a source to `img-src` for them.
- `imagesIn()` decides what counts as an image in a paste or a drop. In the note, text on the clipboard wins over an image. Every drop of files is stopped, since the browser would otherwise leave Folio to open the file.
- Undo can put back a heading from before it had its ID. `lostIds()` returns the ID only to the same bed and name, once in the note. Otherwise a message says the images are still there.
- While the panel is open, a pasted image goes to the patient it names, not to a caret that may be out of view. A copied file's own name on the clipboard does not count as text (`onlyNames()`).
- Nothing deletes an image without a question that says it cannot be undone. Deleting a document for good removes only the images of patients in no other document, Trash included, and none while a note could not be read. Other images without a patient are listed under **Not linked to a patient**. A heading that is no longer a patient heading keeps its ID, but its images are listed there too.
- Images in a backup are a top-level `images` field, which older copies ignore. `readImages()` and `decodes()` check each one. Restore notes first, then images. Never leave images out of a backup without saying so, including when they cannot be read.
- **Seen, next** shows only while the patient on screen is unseen and an unseen patient remains. It is Mark seen's transaction followed by a move, so the mark is one undo step, and undo returns to the patient whose mark was undone. The `seenNext` and `seen` `data-action` keys bring focus back to the same button for the next patient, or to Mark seen on the last unseen one.
- `offerToday()` offers **Copy for today** once a day for each rounds note whose newest version is from an earlier day: when the note opens, when the census updates and when `checkDay()` sees a new day. It needs a list on screen, so a historical version or a comparison shows nothing. Nothing is copied until the user chooses it. `copyRounds()` writes a new document with `carryForward()` on the day of that note's last change and leaves the old one in place.
- `staleSections()` counts whole local days from `data-carried`. `repeatedBlocks()` in `duplicates.js` compares blocks of 40 characters or more across patients, list items one by one, and ignores headings and text repeated inside one note. Both are listed in the Task center and as chips while rounding. Both only point at text; neither changes it.
- The one-patient view hides other notes with decorations. `filterTransaction` rejects edits that reach them. An intentional change elsewhere needs `sortRooms`, `patientTemplate` or `wholeRooms` metadata.
- Blank sections are hidden on screen only while rounding, and the same guard rejects edits that reach them. They are chosen when a patient opens. After that they only come back, so a section emptied while someone works in it stays. Call `unfoldAt()` before putting the caret or new text in a section. Leave the `blankLine` widget and `blankSection` class out of print and downloads.
- `compareNotes()` pairs patients on room and heading together, or on the same stable ID with the same heading. A room alone, a retyped heading and repeated entries must be confirmed by the user. `suggestMatches()` suggests only room and name together. Never remove a note because it is missing from a pasted list.
- The comparison is a second, read-only view. The live editor stays in the page, hidden on screen only, so print and download never contain marks or old text. Keep it out of storage. A failed comparison must say so and never read as "No text changes". Avoid "new", "removed" and "discharged" for patients, since the note cannot show that.
- Export patient keys are document indices, since beds repeat. Start with all patients, all PDF sections and the standard handoff fields. Apply section filters to the source before computing check text. Never persist selections, overrides, temporary titles or patient information in preferences. Keep added page labels and clipboard markup separate from the note.
- Condensed pages must pass `complete()` before they print. It compares them with text read from the document, not from the drawn blocks. If it fails, remove `printCondensed` so any print command gives the full notes. Never clip or shrink text to fit. Everything Folio adds to a page has the class `added`.
- The formatted export must pass `faithful()`, and each writer must pass `check()` on its finished output, before anything is copied or downloaded. Text Folio adds is marked `added`. Note text it leaves out, such as a typed bullet, is marked `dropped`, so neither can hide a lost word. Never remove a typed dash, since it can mean minus or "negative for". Only the Neuro section keeps its own layout. **Summary and interval history** leaves parts out before the check text is read, says so in the title and file name, and is never the starting choice.
- `privacyKinds()` names the kinds of direct identifiers found in the text on screen of the three export windows, never the matching text. It is read again when the patient choice changes. It is a reminder to check, not proof that a note is de-identified, so never describe a note as de-identified because of it.
- Skills live under `folio.skills.1` and in the `skills` field of a backup, never in the library: older copies reject a library entry they do not know, and the whole backup with it. `saveSkills()` keeps entries it cannot read, and a damaged skill never blocks restoring notes. Never write over skills that could not be read.
- A saved skill adds instructions only. Folio's own rules come first in `skillTask()`, and the request limit, exact text, reply shape, value check and review are enforced in code. An imported file is text: never run a script, follow a link or load a file it names.
- New text is checked only for values that are not in the note. Say so next to it. `insertResult()` adds below a section in one undo step, replaces nothing and refuses if the note has changed. It keeps carried-forward status.
- Every AI skill sends only after **Send**, only the text shown, and one request for each patient (capped by the user's **Max requests per run** limit). Keep comments, headings, bed numbers, room labels and times out of it. The only history sent is the lines `readChanges()` finds between the note and `noteADayAgo()` in `editor.js`. A patient without a clear pair gets none, and the dialog says so. Filter both current and earlier text by section before rendering the request. Local review never contacts a service. `connect-src` in `page.html` lists the two services and nothing else, and `media-src blob:` only plays recordings back. Keep the key out of documents, backups, exports and logs.
- `manifest-src 'self'` and `img-src 'self'` in `page.html` exist only for `manifest.webmanifest` and its icons. Add nothing else to them. A missing manifest or icon only removes installation, so the standalone file must still open on its own without them.
- A recording belongs to a document and a heading's `patientId`, never to a bed. `identify()` sets the ID outside undo history. If the heading or document is gone, ask. Never guess from the label. Stop recording when another patient is shown while rounding.
- Recording sends nothing. Only **Transcribe**, **Transcribe all** and **Stop & transcribe** send audio, and only to OpenAI. **Sort into sections** sends the dictated text and nothing from the note. Keep recordings and transcripts out of documents, backups, exports, print and logs. Never raise the version of the `folio` database for them, since older copies could no longer open the notes.
- `addToSections()` adds dictated and AI text below what a section holds, in one undo step, or in place of its single blank line. Delete a recording only after the note holding its text is saved. If that save fails, keep the recording and remove **Insert**, so the text cannot go in twice.
- Recording a bedside conversation is not allowed by this design. It needs its own decision record first (part 4B of the plan).
- Multi-patient runs enforce a per-request timeout, allow stopping remaining requests without discarding completed cards, and pause unstarted queued notes on `401`/`403` or `429` responses instead of hammering the API. The redacted **Run log** records only primitive status, timing, token and check counts — never note text, patient labels, bed numbers, comments or keys. A saved skill is logged as `skill`, without its name or instructions.
- **Refine flagged sections** is strictly user-initiated, previews the exact payload before sending, sends only flagged or omitted non-locked sections (never clean, excluded or repeated sections), enforces a strict schema restricted to those keys, and caps refinement at 1 pass per patient card.
- A reply is untrusted. Check its shape, add it as text only, and use nothing from a cut-off or declined one. `complete()` keeps the original text of a section that did not come back. `compareValues()` checks numbers, dose units, comparisons, checkboxes and `***`, not wording, so never describe a note as verified. A value found only in removed text is marked `earlier`, never treated as matching the note.
- `replaceNote()` replaces only what differs, in one undo step. Keep repeated headings and excluded sections intact. The final preview, value checks, clipboard and replacement share one selection of drafts. Untouched headings keep their times. The `condensed` metadata keeps carried-forward status, since condensing is not a review.
- Page boxes in `paperSizes` were checked on an iPad for Letter. Safari controls its own margins, so test a real iPad before making them larger.

**Time and annotation behavior.** The `Added` mark stores an ISO datetime on a time element. Timed styling uses the insertion time. The timestamp plugin runs before room sorting. Preserve the `patientTemplate`, `sortRooms` and `organizeRooms` transaction metadata so templates, moves, undo and redo do not restamp existing passages.

- A typed `- `, `* `, `> ` or `# ` at the start of a line stays as typed, like a pasted dash. This holds because the timestamp plugin changes every transaction that inserts text, which makes Tiptap's input rules decline. Keep the `privacy_hints` regression that holds it.
- `assignRoom()` links by a stable heading ID. Room labels can change. Removed destinations must offer reassignment. Restrict moves that would split a comment or swallow headings and tables.
- `commitReview()` separates undo steps. Comment text is stored in mark attributes. Keep annotations through formatting and local reload. Preserve `withoutAnnotations()` on copy and paste. Keep private comments out of print and downloaded HTML. Inspect the actual HTML for attributes as well as the visible output.
- Treat pasted text as untrusted input. Use schema parsing, DOM text nodes and escaped template values. Keep client data local. Use fictional examples for tests, screenshots and verbose diagnostics. Avoid logging note text, patient labels, comments or the storage payload.

## Verify before handing off

| Scenario in `test_editor.py` | Coverage to retain |
| --- | --- |
| `resilience` | Typed text stored despite a display fault, partly damaged backups, documents a backup lacks, Cmd/Ctrl + S over a dialog, History while typing, shortcut hints |
| `attestations` | Ticks in both patient lists, keyboard focus, undo, reload, sorting, heading changes, a new day, History, copy and download, resuming rounds |
| `review` | Assign, relink, move, comment lifecycle, room changes, filtering, undo, reload and export boundaries |
| `rounds_paste` | Plain text and rich lists, section recognition, sorting, duplicate beds, saved-note migration and recovery |
| `smart_add` | Possible patients, rooms after names, ages, doses and results that are not rooms, more section names, one-line notes, typed lists, tidying without losing words, comments, links or times |
| `timed_edits` | Time cutoffs, styling, timestamps, undo, history, hover and touch hints |
| `workspace` | Compact history migration, open items, text search, backup round trip, malformed backups, checked HTML snapshots, two-tab updates and a failed Keep both retry |
| `protected_backup` | Wrong password, damaged file, fresh browser restore, no plaintext or password in the file, rollback on collision |
| `snippets` | Create, insert, undo, redo, reload, customize in a different room, duplicate names and selection guards |
| `find_note` | Menu keyboard navigation, match navigation, cross-mark selection, rounding scope, undo and redo, History, print and HTML |
| `saving` | Moving old notes, drafts after one or more closed tabs, retries, older copies of Folio, backup reminders, damaged or cleared storage, limited storage |
| `carried` | Section status after copying, editing, undo, sorting, a second copy and download |
| `typed_patients` | Text typed in Patient list is kept when another form opens, and one button leads |
| `quiet_rounding` | Blank sections on one line, their edit protection, print and download, the formatting bar, Mark seen, Seen, next and Next unseen, two rows of whole buttons with wide fonts down to 320 px |
| `rounding` | Hidden-patient protection, seen status, adding and removing patients, printing and a new day |
| `patient_navigation` | Reading position, keyboard and filtered navigation, skipping seen patients, day rollover, repeated beds and status after undo |
| `changes` | Marks in the note, Changes only, patient pairing, default earlier note, tables, checkboxes, failure message, clean storage, print and download |
| `new_list` | Multiple transfers, shared prefixes, identical labels, new, missing and swapped patients, undo and redo |
| `handoff` | Sheet contents, copy, print and comment privacy |
| `condensed` | All text on the pages, continued patients, long lists and tables, each setting, paper sizes, patient choice, remembered and damaged settings, comment privacy, blocked printing when text is missing |
| `export_options` | Individual PDF sections, landscape, presets, repeated beds, filtered handoff, clipboard formats, continuation rows and cards |
| `formatted` | Agreed layout, joining rules, Neuro as written, patient choice, summary and interval history alone, Word, RTF, HTML, blocked copy and changed patient choice, symbols, merged cells, comment privacy, refusal when text is missing |
| `condense_ai` | Both services with intercepted replies, patient named, Send in view, text sent, key storage, value check, copy, replacement, repeated beds, undo, one-patient view, failures, allowed connections |
| `section_review` | Local and AI review, privacy hints, excluded current and earlier text, swapped values, wording cues, partial edits, clipboard, undo and reload |
| `ai_changes` | Which earlier version is used, removed and added lines, struck-out text, unclear matches, sending without changes, earlier values, updating Interval History alone, bold section names |
| `ai_guardrails` | Request budget cap, token estimates, expanded privacy hints, stop remaining, auth/rate-limit circuit breaker, Retry-After, timeout, bounded 1-pass reflection and redacted run log |
| `custom_skills` | Both kinds of result, import, exact text and rules sent, text in a note kept out of the rules, value check, copy all, insert and undo, repeated beds, unusable replies, backup and restore, deleted and damaged skills |
| `audio_notes` | Dictation with a fake microphone (a stand-in in WebKit and on narrow screens): right patient with repeated beds, sorting and undo, reload in the middle, failures and retry, exact form sent, sorting into sections, insert and undo, deletion, missing patient or document, two tabs, full storage, nothing in print, download or backup |
| `consults` | The mark in both lists and the rounding bar, the filter, undo, sorting, a bed change, a new day, History, copy, download and exports |
| `patient_images` | The panel for repeated beds, sizes and white backgrounds, unusable files, paste and drop, text that comes with an image, a slow file, a bed change, **Copy for today**, History, full storage, nothing in print, copy, download, handoff or AI text, a 320 px layout |
| `image_viewer` | Full screen, arrow keys, actual size, focus, moving, deleting from every day, retyped headings, one ID on two headings, removed patients, Undo and redo of earlier steps, a paste while the caret is out of view, a copied file, deleted documents, unreadable images, two tabs |
| `image_backup` | **Include images**, both formats, restoring twice, damaged entries, failed storage, images that cannot be read, a damaged note, a file too large to build, what changed since |
| `exercise` | Editing, version restore, document isolation, patient creation and removal, download, trash, and the manifest and icon links |
| `dashboard` | Rounding dashboard, section folds, task completion and display preferences |
| `library` | Search, templates, snippets, pins and library backup |
| `customization` | Appearance reset, print isolation, section order, template editing and fill-in snippets |
| `task_workflows` | Repeated beds, task insertion, filtering, review and saved section choices |
| `new_day` | The **Copy for today** bar: a note from an earlier day, a note changed today, **Not now**, a reload, History, a comparison, a new day while the app stays open, the copy itself, a writing document and a 320 px layout |
| `seen_next` | **Seen, next** by pointer and keyboard, the last unseen patient, undo and redo, the chips for sections carried 3+ days and for repeated text, both Task center views, print and download |
| `privacy_hints` | Identifier hints in the three export windows and under the patient choice, typed markers that stay text, the storage and backup readout with the browser's own figures and with fixed ones, a 320 px layout |

Add a focused regression for changed behavior. Check 1440 px Chromium and 820 px touch-enabled WebKit. For layout work, inspect the screenshots and Chromium PDF in the printed artifacts directory. Browser simulation leaves physical tablet behavior unverified.

GitHub Actions runs the unit tests and the suite on every pull request, with Chromium and WebKit as separate jobs, and checks that the committed `index.html` matches its sources. A job that fails lists every failed scenario at its end. For a release, follow [docs/RELEASE.md](docs/RELEASE.md) and update [CHANGELOG.md](CHANGELOG.md). The version in `package.json` is built into the app.

Rebuild, run the suite, export, then open the exported file in a clean profile. Deliver the updated source ZIP and standalone HTML with a short summary of changes, test results and any limits. Keep browser profiles, original clinical documents, personal configuration, generated test outputs and installed packages outside the handoff.
