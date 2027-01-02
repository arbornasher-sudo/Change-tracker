# Patient Images and Consult Mark Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Mark patients as consults, and keep images with each patient in a side panel that carries forward from day to day.

**Architecture:** The consult mark is an attribute on the patient heading, beside `seen` and `attested`. Images live in their own IndexedDB database, keyed by the heading's lasting `patientId`, and are drawn on canvases in a panel beside the note. Note HTML never holds image data.

**Tech Stack:** Plain JavaScript modules bundled by esbuild, Tiptap 3.35 / ProseMirror, IndexedDB, Node's test runner, Python Playwright 1.58.

**Spec:** [docs/superpowers/specs/2027-01-02-patient-images-and-consults-design.md](../specs/2027-01-02-patient-images-and-consults-design.md)

## Global Constraints

- Offline, one HTML file, no new runtime dependency. Do not change the security policy in `page.html`. If canvas drawing fails in WebKit, stop and ask.
- Images: longer side at most 2000 pixels, never enlarged, saved as JPEG at quality 0.9 on white. Files over 30 MB are refused.
- Never raise the version of the `folio` database. Images use `folio-images`, version 1.
- Images and consult marks never appear in print, copy, download, exports or AI requests. No note text, labels or image data in logs or preferences.
- `record()` stores text before anything is drawn. Nothing here may run ahead of it.
- Touch controls are 44 px at tablet sizes. Nothing is cut off at 320 px. `.roundMain` stays at two rows.
- Fixed panel line, exactly: `Use de-identified images only. Check for names, dates and MRNs. Folio cannot detect them in an image.`
- Edit sources only, then `npm run build`, and commit `index.html` with them, since CI compares the two.
- Fictional examples only. Commits end with the attribution lines given for this session.

## Running tests

Unit: `npm run test:unit`. Browser: `npm run build && python3 test_editor.py chromium <scenario>`.

The cloud container has Chromium at `/opt/pw-browsers/chromium` but no WebKit, and must not install browsers. There, run the suite through a small wrapper kept outside the repository that gives `BrowserType.launch` that `executable_path` for Chromium and then runs `test_editor.py`. WebKit runs on GitHub Actions after each push.

## Review Focus

1. **A screenshot pasted into the title, or while a window such as Patient list is open:** nothing is added and nothing breaks. (Task 5)
2. **An image file dropped on the sidebar or header:** the browser must not leave the page to open it. (Task 5)
3. **Changing document or patient while a large image loads:** it goes to the patient it was added for. (Task 5)
4. **A screenshot with a transparent background:** it is saved on white, not black. (Task 4)
5. **One stored image that cannot be read:** it shows a short message in its place, and the others still appear. (Task 6)

## Files

| File | Change |
| --- | --- |
| `rounding.js`, `annotations.js` | The `consult` attribute, and its removal on copy and paste |
| `patient-list.js` | Consult button, tag and filter. The current patient, exposed for the panel |
| `patient-images.js` (new) | Page-free rules: sizes, reading and writing backup entries, which IDs are still in use |
| `image-store.js` (new) | The `folio-images` database |
| `image-file.js` (new) | Turns a file into a reduced JPEG, and bytes into a drawn canvas |
| `images-view.js` (new) | Panel, thumbnails, full-screen viewer, moving and deleting |
| `editor.js`, `page.html`, `editor.css` | Wiring, markup and styles |
| `storage.js` | One more figure in `backupLine()` |
| `tests/node/patient-images.test.js` (new), `tests/node/rounding.test.js`, `tests/node/storage-text.test.js`, `test_editor.py` | Tests |
| `export.py`, `README.md`, `CHANGELOG.md`, `AGENTS.md`, `docs/decisions/` | Packaging and documentation |

---

### Task 1: Consult mark in the lists

**Files:** Modify `rounding.js`, `annotations.js`, `patient-list.js`, `editor.js`, `editor.css`. Test `tests/node/rounding.test.js`, `test_editor.py`.

**Interfaces:**
- Produces: heading attribute `consult` (boolean, default `false`, `keepOnSplit:false`, written as `data-consult="true"`); `consult` on each row of `roomRanges()`; in `editor.js`, `markHeading(pos, name, value)` and `consultButton(row) → HTMLButtonElement`; scenario `consults(browser,width)`.

- [ ] **Step 1: Write the failing unit tests** in `rounding.test.js`. Build a heading with `{...heading.attrs,consult:true}` as the existing `carryForward` test does.
  - `roomRanges reports consults`: two patients, the first marked; `rows.map(r => r.consult)` equals `[true,false]`.
  - `carryForward keeps the consult mark`: no recorded `setNodeAttribute` call has the name `consult`.
  - `withoutAnnotations removes the consult mark`: `withoutAnnotations(document.slice(0,document.content.size))` has `attrs.consult === false` on the heading.
- [ ] **Step 2:** Run `npm run test:unit`. Expected: the three new tests fail.
- [ ] **Step 3: Implement the attribute** in `RoomStatus.addGlobalAttributes()` for headings, in `roomRanges()`, and in `withoutAnnotations()` (both its condition and its reset). In `download()` in `editor.js`, remove `data-consult` along with the three it already removes.
- [ ] **Step 4:** Run `npm run test:unit`. Expected: all pass.
- [ ] **Step 5: Write the failing browser scenario** `consults`, after `attestations`, and add it to `scenarios`. Use `start()`. Assert:
  - In Patient list, the button named `Consult for bed 07` has `aria-pressed="false"`. After a click it is `true`, the dialog is still open, and the row shows a `.consultTag` reading `Consult`.
  - The sidebar row for bed 07 shows the same tag. Beds 04 and 09 do not.
  - The filter `Consults` shows `1` and lists only bed 07. With no consults the filter is absent.
  - One Undo clears the mark and one Redo restores it. It survives a reload.
  - Carried-forward badges are unchanged by marking.
  - Retyping the heading keeps the tag.
  - **Copy rounds for today** keeps it. In History the button is disabled.
  - Copied HTML (Chromium) and downloaded HTML contain `Seizure monitoring` and no `data-consult` or `consultTag`. With print media, no `.consultTag` is visible.
- [ ] **Step 6:** Build and run `consults`. Expected: FAIL, no such button.
- [ ] **Step 7: Implement.** Move the body of `attestBox`'s `onchange` that keeps undo steps apart and Resume rounding in place into `markHeading(pos,name,value)`, and use it for both. `consultButton(row)` toggles `consult`, is named `Consult for bed <bed>`, is described by the issue, and is disabled while `preview`. Pass it to `patientList()` and place it in `.patientStats`. Add the tag under the name in `updateCensus()` and in Patient list, updating the open dialog after a click. Add `['Consults',({row}) => row.consult]` to `choices`, skipped at zero like `Repeated beds`. Its count and the filtered rows update on a click.
- [ ] **Step 8:** Run `consults attestations patient_navigation rounding`. Expected: each prints `passed`. Look at the sidebar and Patient list screenshots at 1440 px.
- [ ] **Step 9: Commit** `Add a consult mark to the patient lists`.

### Task 2: Consult button while rounding

**Files:** Modify `editor.js`, `editor.css`. Test `test_editor.py`.

**Interfaces:** Consumes `markHeading` and `row.consult` from Task 1.

- [ ] **Step 1: Extend `consults`.** After **Start rounding**, `#roundBar .roundItems` has a button named `Consult` with `data-action="consult"` and `aria-pressed="false"`. A click sets it to `true`, keeps focus on it, and leaves the patient on screen and **Mark seen** unchanged. **Next patient** shows it as `false`. After a reload, **Resume rounding** still opens the marked patient. In the touch run, at 390, 360 and 320 px wide, `document.body.scrollWidth<=innerWidth` and the button is at least 44 px tall.
- [ ] **Step 2:** Run `consults`. Expected: FAIL, no `Consult` button in the bar.
- [ ] **Step 3: Implement** it in `renderRound()` as the first item of `.roundItems`, made with `action(...)` so focus returns. That row now always shows. When on, it has the tag's appearance, so no second tag is needed in the bar.
- [ ] **Step 4:** Run `consults quiet_rounding rounding seen_next`. Expected: each prints `passed`.
- [ ] **Step 5: Commit** `Add the consult button to the rounding bar`, then push and check both CI jobs.

### Task 3: Image rules without a page

**Files:** Create `patient-images.js`, `tests/node/patient-images.test.js`. Modify `export.py`.

**Interfaces:**
- An image record is `{id, patientId, docId, label, at, width, height, size}`. `label` is the heading it was added under, as `Bed 07 · Seizure monitoring`. `size` is in bytes.
- Produces:
  - `maxSide = 2000`, `maxFile = 30*1024*1024`
  - `fitSize(width, height) → {width, height}`
  - `idsIn(docs, {current=false}={}) → Set<string>`: patient IDs in the newest version only, or in every version including the `pool`
  - `unlinked(images, docs) → image[]`: images whose ID is in no document's newest version
  - `packImage(image, bytes: Uint8Array) → object`: the record plus `data` in base64
  - `readImages(value) → {images: {image, bytes}[], damaged: number}`

- [ ] **Step 1: Write the failing tests.**
  - `fitSize`: `(4000,3000)` gives `2000×1500`; `(800,600)` is unchanged; `(10000,2)` gives `2000×1`.
  - `idsIn`: an ID only in an older version stored as `parts` and `pool` is found by default and not with `{current:true}`.
  - `unlinked`: an image whose ID is in the newest version of a trashed document is not listed.
  - `packImage` then `readImages` returns the same record and bytes for a 200,000-byte array that starts `FF D8 FF`.
  - `readImages(undefined)` gives no images and `damaged` 0. A value that is not an array gives `damaged` 1.
  - Each of these is skipped and counted, while a good entry beside it is kept: no `id`; an `id` over 64 characters; `at` of `'x'`; `width` 2001; `height` 0; bytes that do not start `FF D8 FF`; invalid base64; over 8 MB decoded.
  - Unknown fields are dropped. `size` is taken from the bytes, not the file. `label` is cut to 300 characters.
- [ ] **Step 2:** Run `npm run test:unit`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement.** Encode and decode base64 in chunks, since one call with all the bytes overflows the stack. Read IDs with a pattern for `data-patient-id="…"`. Add both files to the list in `export.py`.
- [ ] **Step 4:** Run `npm run test:unit`. Expected: all pass.
- [ ] **Step 5: Commit** `Add the rules for patient images`.

### Task 4: Panel with images from a file, and the WebKit check

**Files:** Create `image-store.js`, `image-file.js`, `images-view.js`. Modify `page.html`, `editor.css`, `editor.js`, `patient-list.js`, `export.py`. Test `test_editor.py`.

**Interfaces:**
- Consumes: Task 3.
- Produces:
  - `imageStore`: `list() → Promise<image[]>` without bytes, `add(image, bytes)`, `bytes(id) → Promise<Uint8Array|undefined>`, `move(ids, {patientId, docId, label})`, `remove(ids)`, `restore(entries: {image,bytes}[]) → Promise<number>` (adds only missing IDs, in one transaction, and returns how many)
  - `prepareImage(file) → Promise<{bytes,width,height}>`, which rejects with an `Error` whose message is `size` or `read`
  - `drawImage(bytes, canvas, maxSide?) → Promise<void>`
  - `setupImages({panel, toggle, dialog, button, element, openDialog, notify, target, patients, identify, documents, changed}) → {toggle(open), refresh(), follow(), add(files, to), forget(docs), get open}`
  - `target() → {docId, pos, id, label, readOnly} | undefined`, the current patient. `patients()` gives the same for every patient in the open note. `changed()` tells the editor to save the open document, so the backup reminder counts it.
  - `trackPatient()` gains `get active` and an `onSelect` option called when the patient changes.

- [ ] **Step 1: Write the failing scenario** `patient_images`, with helpers that make a PNG of a given size and color on a canvas and read the `folio-images` stores. Use two patients in the same bed, as `run_audio_notes` does. Assert:
  - **Images** is hidden in a writing document and shown in rounds. With the caret in the first patient the panel heading reads `Images · Bed 04 · Firstname`, and the fixed line is there.
  - With no current patient it reads `Click in a patient’s note to see their images.`
  - A 3000×1500 PNG chosen through the file input gives one `.imageThumb` canvas, the message `Image added to Bed 04 · Firstname`, a badge of `1`, and a stored record of 2000×1000 whose bytes start `FF D8 FF`.
  - A fully transparent PNG is stored with a white pixel at 5,5.
  - Two files, one of them text renamed `.png`, add one image and say `broken.png could not be read as an image.` A file over 30 MB says `large.png is over 30 MB.` Build that one in the page.
  - Moving to the second patient, by caret and by **Next patient**, shows no images. Going back shows one. The note's HTML never contains `canvas` or `data:`.
  - A bed change through the heading, a reload and **Copy rounds for today** all keep the image. It is newest first beside a later one.
  - Opening Comments or History closes the panel, and the reverse. Escape closes it. During a comparison the button is disabled.
  - In History the image shows and **Add images** is disabled.
  - With `IDBObjectStore.prototype.put` made to throw `QuotaExceededError` for `folio-images`, no thumbnail appears and the message is `The image was not saved. Check available space.`
  - With IndexedDB unavailable, as the `saving` scenario sets up limited storage, the panel says `Images are not available because this browser limits storage.` and **Add images** is disabled.
  - With print media the panel is hidden. Downloaded HTML, copied HTML, the handoff sheet and the AI preview contain no trace of it.
  - No requests to `http` and no page errors. Screenshots at 1440, 820 and 390 px.
- [ ] **Step 2:** Run `patient_images`. Expected: FAIL, no **Images** button.
- [ ] **Step 3: Implement storage and files.** Follow `audio-store.js`, with an `images` store for records and a `data` store for bytes, so a list never loads bytes. In `prepareImage`, decode with `createImageBitmap(file,{imageOrientation:'from-image'})`, fill the canvas white, draw at `fitSize`, and save with `toBlob`. Refuse SVG. Close each bitmap after drawing.
- [ ] **Step 4: Implement the panel.** Markup copies `#comments` and its `#commentsToggle`. Add `#images` and `#imagesToggle` to the print-hidden, dark and responsive rules beside those. Generalize `toggleComments` and `closeHistory` so only one of the three is open. In `target()`, use the patient on screen while rounding and `context.active` otherwise. `add()` must call `identify(pos)` before its first `await`, so the patient is fixed at once. Show an image only after `imageStore.add` has finished. Discard a draw that ends after the panel has moved on. Refresh when the window regains focus.
- [ ] **Step 5:** Run `patient_images audio_notes patient_navigation review changes`. Expected: each prints `passed`. Look at the screenshots.
- [ ] **Step 6: Commit** `Add the patient images panel`, push, and wait for CI.
- [ ] **Step 7: Gate.** The WebKit job must pass `patient_images`. If canvas decoding or drawing fails there, stop and ask the user. Do not change `img-src`.

### Task 5: Paste and drop

**Files:** Modify `editor.js`, `images-view.js`, `editor.css`. Test `test_editor.py`.

**Interfaces:** Consumes `add(files, to)` from Task 4. Produces `imagesIn(data: DataTransfer) → File[]` in `images-view.js`: raster image files only.

- [ ] **Step 1: Extend `patient_images`** with synthetic paste and drop events carrying files. Assert:
  - A paste in the second patient's note adds the image there, opens the panel on that patient, and leaves the note's text unchanged.
  - A paste in the panel, and a drop on it, go to the patient it names.
  - A drop on the first patient's note while the caret is in the second goes to the first.
  - A clipboard with plain text and an image pastes the text and adds nothing.
  - A clipboard with HTML holding only an `<img>` plus the image file adds the image.
  - Above the first patient: nothing is added, and the message is `Click in a patient’s note first, then paste the image.`
  - In a writing document: `Images can be added to patients in a rounds note.`
  - In the title, and with Patient list open: nothing is added and there are no errors.
  - A drop on the sidebar calls `preventDefault` and adds nothing.
  - With `createImageBitmap` delayed, switching to the other patient, and then to the other document, still stores the image under the first patient's ID.
  - In History, a paste adds nothing.
- [ ] **Step 2:** Run it. Expected: FAIL at the first paste.
- [ ] **Step 3: Implement.** Check for images at the top of `pasteRounds()`, only when the event is in the note and `text/plain` is empty. Use `view.posAtCoords` for a drop on the note. Handle `dragover` and `drop` on `document` only when files are being dragged, so dragging selected text and the sorting in Condensed PDF still work. Outline the panel while an image is over it.
- [ ] **Step 4:** Run `patient_images rounds_paste smart_add condensed`. Expected: each prints `passed`.
- [ ] **Step 5: Commit** `Add images by paste and drop`.

### Task 6: Viewing, moving and deleting

**Files:** Modify `images-view.js`, `editor.js`, `editor.css`. Test `test_editor.py`.

**Interfaces:** Consumes `unlinked`, `idsIn`, `imageStore.move`, `imageStore.remove`, `patients()`. `forget(docs)` removes images whose ID was in the deleted document and is in no version of `docs`.

- [ ] **Step 1: Extend `patient_images`.** Assert:
  - Choosing a thumbnail opens a full-screen dialog named `Bed 04 · Firstname · 1 of 2`. Right Arrow and **Next image** go to 2, and **Next image** is then disabled. Choosing the image switches `.actualSize` on and off. Escape closes it and focus returns to the thumbnail.
  - **Move to another patient** lists the patients in the note, telling two entries in the same bed apart by heading. Choosing one moves the image and says `Image moved to Bed 04 · Secondname`.
  - **Delete** asks `Delete this image? It is removed from every day’s note and cannot be undone.` Cancel keeps it. OK removes the record and its bytes, and the earlier day's note no longer shows it.
  - After the heading is retyped, the thumbnail says `Added under Bed 04 · Firstname`. An unchanged heading shows no such line.
  - With the same `data-patient-id` on two headings, neither shows images, and the panel asks `Two patients share these images. Whose are they?` Choosing one gives the other heading a new ID.
  - After removing the patient from the only document that has it, the panel lists the image under `Not linked to a patient (1)`, where it can be moved or deleted.
  - Deleting a document permanently says how many images go with it, and removes only those of patients in no other document.
  - With the bytes of one of two images removed from the store, that one reads `This image could not be read.`, and the other is drawn.
  - In History, move and delete are disabled.
- [ ] **Step 2:** Run it. Expected: FAIL, the dialog does not open.
- [ ] **Step 3: Implement.** Use the shared dialog through `openDialog`, with the class `imageViewer`. Work out the images to delete before `store.remove(d)`, and delete them only if that succeeds. Add `and N images` to the existing confirmation when N is above zero.
- [ ] **Step 4:** Run `patient_images workspace exercise audio_notes`. Expected: each prints `passed`. Look at the viewer screenshots at 1440, 820 and 390 px.
- [ ] **Step 5: Commit** `View, move and delete patient images`.

### Task 7: Backup and restore

**Files:** Modify `editor.js`, `page.html`, `images-view.js`, `image-file.js`, `storage.js`. Test `tests/node/storage-text.test.js`, `test_editor.py`.

**Interfaces:**
- Consumes `packImage`, `readImages`, `imageStore.restore`.
- Produces `backupText(withImages: boolean) → Promise<{text, warning}>` with images in a top-level `images` array; `backupLine({at, changed, images=0}, …)`; `decodes(bytes) → Promise<boolean>` in `image-file.js`.

- [ ] **Step 1: Write the failing unit test.** `backupLine({at,changed:1,images:2})` ends `1 document and 2 images changed since`. `{images:1}` alone ends `1 image changed since`. Existing wording is unchanged without images.
- [ ] **Step 2: Extend `patient_images`.** Assert:
  - The Backup window has a ticked checkbox starting `Include images (2 · `. With no images it is absent.
  - A plain backup has two entries in `images`. Unticked, it has no `images` field, and the download message says `Images are not included.`
  - An encrypted backup restored in a fresh context brings back the notes and both images on the right patients, and the message includes `2 images`. Restoring again adds none.
  - A backup with one good entry, one with JPEG bytes that do not decode and one malformed restores the good one and says `2 images could not be read`.
  - With `folio-images` made to fail, the notes are still restored and the message says `The images could not be saved. Keep your backup.`
  - With `JSON.stringify` made to throw `RangeError` when images are included, no file is downloaded and the message is `This backup is too large with its images. Clear Include images and try again.`
  - After a backup, adding an image makes the backup window say that an image changed since.
- [ ] **Step 3:** Run both. Expected: FAIL.
- [ ] **Step 4: Implement.** Load image bytes first, then build the text in one go, so later typing cannot slip into the file. Keep the window open and its buttons disabled meanwhile. Restore notes with `store.restoreMissing` first and images after. Update the panel text about what a backup holds. After an image is added, moved or deleted, `changed()` calls `save(current)`.
- [ ] **Step 5:** Run `npm run test:unit`, then `patient_images protected_backup workspace resilience library privacy_hints custom_skills`. Expected: all pass.
- [ ] **Step 6: Commit** `Include patient images in backups`, push, and check both CI jobs.

### Task 8: Two tabs, documentation and release checks

**Files:** Modify `test_editor.py`, `README.md`, `CHANGELOG.md`, `AGENTS.md`, `export.py`, `verify_export.py`, `docs/decisions/INDEX.md`. Create `docs/decisions/ADR-0007-store-patient-images-separately.md`.

- [ ] **Step 1: Extend `patient_images`** with a second page in the same context. An image deleted in one tab disappears from the other after a `focus` event, and choosing it before that says `This image could not be read.` with no page error. Fix what this finds.
- [ ] **Step 2: Write the documentation.**
  - `README.md`: a section each for patient images and consults, covering paste, drop, the camera, carrying forward, that deleting affects every day, backups, storage without encryption, and de-identified images only.
  - `CHANGELOG.md`: two entries under **Added**.
  - `AGENTS.md`: the four new files in the owning-code table, the invariants in the spec, both scenarios in the coverage table, and the scenario count, thirty-six to thirty-eight.
  - ADR-0007, accepted 2027-01-02: a separate database, reduced JPEGs without the original, one shared set for each patient, and canvas drawing so the security policy is unchanged. Add it to the index and to `export.py`.
- [ ] **Step 3:** Run the full Chromium suite, `npm run test:unit` and `npm run export`. Expected: no failed scenarios, and the export lists no missing files. `verify_export.py` needs WebKit, so CI runs it.
- [ ] **Step 4: Commit** `Document patient images and the consult mark`, push, and confirm that CI passes in both browsers and in the `standalone` job.
- [ ] **Step 5: Report what is still unverified:** HEIC photos, and the camera, paste and drag on a physical iPad.
