# Safer saving

Approved in conversation on 2026-12-28. Moves notes from one localStorage value (about 5 million characters for everything) to IndexedDB, one record per document.

## Why

Measured in Chromium, 20 fictional patients per daily note, 60 saved edits each, CPU slowed 4x: 14 notes gave about 260 ms per keystroke and 20 notes could not be saved at all.

## Saving

- A text edit writes the current version of that document to a localStorage draft at once. The document and its history go to IndexedDB after 0.3 s of quiet, and at least every 2 s.
- "Saved locally" appears only after the transaction commits. The draft is then removed.
- A draft found at launch, whose tab is gone, is restored on top of the saved note. If the note has since changed elsewhere it becomes a separate document.
- If a draft cannot be written, each edit is saved without waiting.

## Moving old notes

- One transaction copies every document, reads it back, compares every version and then commits. Any mismatch or interruption leaves nothing behind.
- The old value is never changed. It can be removed from Backup, after a backup made since the move.
- If an older copy of Folio later changes the old value, its changed documents arrive as copies.
- Without IndexedDB, Folio works as before and says storage is limited. After a move it never falls back to the old value, which would show stale notes as current. It says the notes could not be opened.

## Tabs

- Each document has a revision token, checked inside the saving transaction. Different documents never conflict.
- An idle tab adopts another tab's saves. If both changed one document, the second stops saving it and offers **Keep both**. Folio never merges or picks a winner.

## Failure and backup

- "Not saved" stays up with **Download backup**, and saving is retried every 5 s. The backup includes text on screen.
- A damaged record is left alone and reported. The others open.
- If the database disappears while a tab is open, the tab writes its notes back.
- The sidebar shows the age of the last backup. After 3 days with changes that are not in one, a banner offers **Download backup** or **Tomorrow**.
- Fresh or missing storage offers **Restore from backup**.

## Left out

Syncing devices, encryption, saving to a disk file and trimming history.
