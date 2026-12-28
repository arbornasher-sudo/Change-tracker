# In-context change comparison

Replaces the "What changed" dialog with a read-only view of the whole note. Approved in conversation on 2026-12-28.

## View

- **Show what changed** (Document options or History) shows the note on screen with additions underlined and deletions struck through. A bar holds the earlier note, a change count, previous and next, **Changes only** and **Done**.
- The newer side is the version on screen. The earlier side is an older version of the document, or another document.
- For rounds the default is this document's last version before that day, then the most recent earlier rounds document, then the previous version. With no sensible default the reader is asked to choose.
- **Changes only** hides unchanged sections. Patient headings stay, marked "No text changes".
- Wording and checkbox state count. Formatting and comments do not.

## Matching patients

| Evidence | Result |
| --- | --- |
| Same room and heading text, once in each note | Compared |
| Same permanent ID and heading text, different room | Compared, "Moved from Bed X" |
| Same room, different heading text (with or without an ID) | Separate, "Compare anyway" |
| Same heading text, different room, no ID | Separate, "Compare anyway" |
| Repeated room and heading | Separate, the reader chooses the pair |
| Room with no heading text | Separate. A room alone is not evidence |
| Only in one note | "Not in earlier note" or "Not in this note" |

Folio never says admitted, discharged, new or removed. Choices last until the view closes or another note is picked.

## Structure

- `compare.js` stays free of page and storage access. `outline()` records the document position of every word.
- `compare-view.js` turns a comparison into ProseMirror decorations for a second, read-only view.
- `editor.js` owns the bar, the choice of notes, and entering and leaving.
- The live editor stays in the page, hidden on screen only. Print and Download HTML use it, so they are complete and never contain marks or old text.

## Failure

- A failed comparison says "Couldn't compare these notes", never "No text changes". A word that does not line up with the document is a failure.
- Very long rewrites show both sides whole. A table whose rows or columns changed is not merged word by word: the old and new are shown whole.
- Old text is inserted with `textContent` only. Nothing is written to notes, history, storage or backups.

## Left out

Printing changes, accepting or rejecting them, and remembering manual matches.
