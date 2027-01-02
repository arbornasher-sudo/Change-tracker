# ADR-0007: Keep patient images beside the notes, in a separate database

Date: 2027-01-02. Status: accepted.

## Context

The user wanted images with each patient's note, still there the next day, in a viewer that is not part of the note's text. Until now Folio removed every image from pasted content, and its security policy blocks image elements.

## Decision

Show images in a panel beside the note and store them apart from it.

- Keep images in their own IndexedDB database, `folio-images`, with a record for each image and its data in a second store.
- Tie an image to the patient heading's lasting ID, never to the bed. **Copy for today** keeps that ID, so every day's note shows the same set.
- Save a JPEG with the longer side at most 2000 pixels. The original file is not kept, and its hidden details, such as where a photo was taken, go with it.
- Draw images on canvases. The security policy stays as it was.
- Never put images in the note, print, copy, downloads, exports or AI requests. Backups contain them unless the user clears **Include images**.

## Rationale

- **Images inside the note** would sit in its text, follow it into every version, and reach print and exports.
- **The notes database** would need a higher version, which would stop older copies of Folio from opening the notes.
- **A copy of each image for each day** would fill the browser's storage within weeks.
- **Allowing image elements in the policy** would also have allowed pasted content to load them.

## Consequences

- Deleting an image removes it from every day's note and cannot be undone. Folio asks first and says so.
- Old versions show the images the patient has now, not those of that day.
- A heading reused for someone else keeps its ID, and so its images. Each image says which heading it was added under when that differs.
- Images can show names, dates and record numbers, and Folio cannot detect them. The panel always says to use de-identified images only.
- Images are stored without encryption, like notes, and make backups much larger.
- A reduced JPEG can hide fine detail. It is not a diagnostic copy.
- HEIC photos depend on the browser. HEIC, the camera, and paste and drag on a physical iPad were untested when this was adopted.

Design: [Patient images and consults](../superpowers/specs/2027-01-02-patient-images-and-consults-design.md). Code: [images-view.js](../../images-view.js), [image-store.js](../../image-store.js), [image-file.js](../../image-file.js), [patient-images.js](../../patient-images.js).
