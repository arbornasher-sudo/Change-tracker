# ADR-0001: Save notes in IndexedDB

Date: 2026-12-28. Status: accepted.

## Context

Folio kept every note and its history in one localStorage value, limited to about 5 million characters, and rewrote all of it on each keystroke. In Chromium with the CPU slowed 4x, daily notes of 20 fictional patients with 60 saved edits each took 262 ms per keystroke at 14 notes. Saving failed at 20.

Folio is used on several devices, as a local file and from a website. It must work offline, without a server.

## Decision

Keep one record per document in IndexedDB. Keep a small localStorage draft of the text being typed until its save is confirmed. Copy and compare old notes before switching, and leave the old value in place until the user removes it.

## Rationale

- **Trimming localStorage** was a smaller change, but it kept the limit and permanently deleted old versions.
- **Saving to a file on disk** does not work in Safari on iPad.
- **IndexedDB** has far more room, saves one document at a time and keeps all history. Its saves finish later rather than at once, which is why drafts are needed.

## Consequences

- Typing cost no longer grows with the number of notes: 54 ms at 14 notes and 66 ms at 90 in the same test.
- Going back is hard. Older copies of Folio cannot see notes saved since the move, only the old value. A return to the old storage would need its own migration and would meet the old size limit.
- After a move, Folio must never fall back to the old value, which would show stale notes as current.
- Browsers can still clear this storage, so Folio reminds the user to download backups. Devices do not sync.
- Safari and a physical iPad were untested when this was adopted.

Design: [Safer saving](../../.internal/specs/2026-12-28-safer-saving-design.md). Code: [storage.js](../../storage.js).
