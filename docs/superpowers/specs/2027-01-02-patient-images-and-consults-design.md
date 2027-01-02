# Patient images and consult mark

Date: 2027-01-02. Status: approved by the user on 2027-01-02.

## Intent

Two additions to rounds notes:

1. Keep images with the patient they belong to, in a viewer beside the note, and have them still there the next day.
2. Mark which patients are consults.

Asked for by the user: an intuitive way to add images, images carried forward, a viewer for each patient that is not part of the note text, and a way to say whether a patient is a consult. They chose the side panel. Items marked **(call)** were filled in while writing this and can be changed.

A consult is read as a patient the team is seeing as a consultant, as opposed to a primary ICU patient. The user was shown this reading and did not correct it.

## Goals

- Adding an image takes one action: paste, drop, or choose a file or take a photo.
- It is always clear which patient an image belongs to, and a mistake is easy to put right.
- Images survive a bed change, sorting, Copy for today, History, a reload, and backup and restore.
- Consults can be seen at a glance and filtered.

## Not included

- Captions, drawing on images, measuring, side-by-side comparison, DICOM files and video.
- Images in writing documents. They belong to patients.
- Guessing a consult from the words of a pasted list.
- Consult marks or images on printed, copied, exported or downloaded notes, or in AI requests.

## What would make this a failure

- An image shown under the wrong patient.
- An image lost without the user being told.
- Note text that is slower to save or harder to restore because of images.
- Anything sent over the network.

## Approaches

| Approach | Trade-off | Outcome |
| --- | --- | --- |
| **Side panel** that follows the current patient, like Comments | Note and images are visible together. The note is narrower on a tablet | **Chosen by the user** |
| **Separate window** over the note | Larger images at once. Covers the note and must be opened for each patient | Not chosen |
| **Thumbnails under the patient heading** | Always in view. Crowds the note and sits in its text | Ruled out |

For the consult mark there is one sensible way: a mark on the patient heading, next to the existing seen and attested ones. A word typed in the heading could not be filtered reliably and would change the heading. A separate list would lose track of patients who move.

## Images

### Panel

- An **Images** button in the header, beside **Comments**, shows the number of images for the current patient. It appears in rounds notes only.
- The panel opens in the same place as Comments and History, and only one of the three is open at a time. On a phone it takes the lower part of the screen, as Comments does.
- Its heading names the patient: **Images · Bed H22-3 · Example**. It follows the patient on screen while rounding, and otherwise the patient named in the header. With no current patient it says to click in a patient's note.
- Images are thumbnails, newest first, each with the date it was added.
- **Add images** opens the file picker. On an iPad that offers the camera and photo library.
- A fixed line reads: "Use de-identified images only. Check for names, dates and MRNs. Folio cannot detect them in an image."

### Adding

- **Paste in the panel** or **drop on the panel**: goes to the patient named in the panel.
- **Paste in the note**: goes to the patient named in the open panel, or to the patient holding the caret while the panel is closed. **Drop on the note**: goes to the patient under the pointer. The panel then opens on that patient. **(call)**
- If the clipboard also holds plain text, as with cells copied from Excel, the text is pasted as today and the image is ignored. The name of a copied file is not such text. **(call)**
- If there is no patient at that place, nothing is added and a message says why.
- The patient is fixed at the moment of pasting or dropping, so moving on while an image loads cannot change it.
- A message confirms each addition by name: "Image added to Bed H22-3 · Example".
- Several images can be added at once. One that fails does not stop the rest, and is named in a message.

### Viewing and correcting

- Choosing a thumbnail opens it full screen. Arrow keys, or buttons, step through that patient's images. Escape closes. Choosing the image switches between fitting the screen and actual size. **(call)**
- Each image has **Move to another patient** and **Delete**. **(call)** Delete asks first and says that it is removed from every day's note and cannot be undone. Undo in the note does not affect images.

### Which patient, and carrying forward

- An image belongs to the lasting ID on a patient heading (`patientId`), as recordings do, never to a bed. `identify()` gives a heading its ID when the first image is added.
- **Copy for today** keeps that ID, so both days show the same single set. Nothing is duplicated. An image added today also shows in yesterday's note if the patient had an ID when the copy was made. A patient given a first image after the copy has images from that day on.
- Each image stores the patient heading it was added under. If the heading now differs, the image says "Added under Bed 1234 · Example", so a heading reused for another patient is noticed. **(call)**
- If two headings in a note carry the same ID, neither shows images, and the panel asks which one is meant. Folio never guesses.
- Images whose ID is in no document's current version, for example after restoring an older version or removing a patient, are listed under **Not linked to a patient** at the bottom of the panel. They can be moved to a patient or deleted. Nothing is deleted automatically in this case. **(call)**
- Deleting a document permanently also deletes the images of patients who appear in no version of any other document. The confirmation says how many. **(call)**
- While viewing an older version, images can be looked at but not added, moved or deleted.
- During a comparison the panel is closed and its button is off, like Comments. The comparison has no current patient, so the panel could show one patient's images beside another's note. (Changed while planning. The approved draft allowed looking at images there.)

### Storing

- Each image is read, scaled so its longer side is at most 2000 pixels, and saved as a new JPEG. This keeps files small and drops hidden details such as the location in a phone photo. Small images are never enlarged. The original is not kept. **(call)**
- Files over 30 MB and files the browser cannot read are refused with a message. **(call)**
- Images go in their own IndexedDB database, `folio-images`. Raising the version of the notes database would stop older copies of Folio from opening the notes. Image bytes never enter note HTML or History.
- An image appears in the panel only after it is stored. If storage is full, the message says it was not saved.
- Images are stored without encryption, like the notes. Where IndexedDB is missing, the button explains that images are unavailable.
- Another open tab picks up changes when its panel is next drawn or its window regains focus.

### No change to the security policy

The earlier message said the rule blocking images would have to be loosened. It does not. Images can be drawn on a canvas from stored bytes, which the policy in `page.html` already allows. This was tried under the real policy in Chromium: reading, scaling, JPEG saving and drawing all worked, while an ordinary image element was blocked. WebKit was not available to try, so check it there first. If it fails, stop and ask before changing `img-src`.

### Backups

- Both kinds of backup have an **Include images** checkbox, ticked at first, showing the count and size. It appears only when there are images.
- Images go in a separate top-level `images` field. Older copies of Folio ignore fields they do not know, so they can still restore the notes.
- `readBackup()` checks each image as untrusted: known fields only, JPEG only, limits on size, and it must decode. Unreadable ones are skipped and counted in the message.
- Restoring adds missing images and never replaces one. Notes are restored first, so an image failure cannot block them, and it is reported separately.
- If a backup with images is too large to build, the message says so and suggests leaving images out. It never leaves them out silently.
- Adding, moving or deleting an image counts as a change for the backup reminder. **(call)**

## Consult mark

- Stored on the patient heading as `data-consult`. Turning it on or off is one undo step, and it follows sorting, History, bed changes and backups.
- It stays until changed. **Copy for today** keeps it, unlike seen and attested.
- It is turned on or off in two places: a **Consult** button on each row of **Patient list**, and the same button in the second row of the rounding bar. **(call on placement)**
- When on, the word **Consult** shows as a small tag under the patient's name in the sidebar, in Patient list and in the rounding bar. It is a word, not a color alone.
- Patient list gains a **Consults** filter with a count, shown when there is at least one.
- Marking a consult is not a review: it does not clear carried-forward status or move **Resume rounding**.
- Editing the heading keeps the mark, since a diagnosis is often reworded. **(call)**
- Older versions show it and cannot change it.
- It is removed on copy, paste and download, and does not appear in print, exports or AI requests.

## Constraints

- Follow `AGENTS.md`: offline, one HTML file, no new runtime dependency, text stored before anything is drawn, no patient details in logs or preferences.
- Touch controls of 44 px at tablet sizes. No cut-off controls at 320 px. The rounding bar must keep whole buttons in two rows.

## Delivery

Two separate pieces, consult mark first because it is small and independent. Each has its own tests and can be released alone.

- Browser scenarios `consults` and `patient_images` in `test_editor.py`, in Chromium and WebKit. The images one covers repeated beds, a bed change, Copy for today, an older version, text with an image on the clipboard, full storage, backup and restore, two tabs, and that print, download, copy and AI text hold no trace.
- Unit tests for reading images from a backup and for the consult mark in `carryForward()`.
- Updates to `README.md`, `CHANGELOG.md`, `AGENTS.md` and the file list in `export.py`.
- A decision record, ADR-0007, for storing images in their own database as reduced JPEGs. ADR-0006 is already set aside for bedside recording.

## Left to the builder

File and function names, thumbnail size and caching, exact icon and spacing, message wording beyond the quoted lines, and how tabs notice each other's changes.

## Not verified

Canvas drawing in WebKit, HEIC photos, and the camera and paste on a physical iPad.
