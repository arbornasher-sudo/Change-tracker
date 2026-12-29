# ADR-0003: Send recent changes, including removed wording, to the AI service

Date: 2026-12-29. Status: accepted. Amends [ADR-0002](ADR-0002-send-notes-to-ai-with-the-users-key.md), which left history out of requests.

## Context

Condense with AI received only the current note. It could shorten Interval History but could not tell what was new, so a paragraph carried over from yesterday stayed yesterday's. Showing a trend such as "Na 128 -> 134" needs the value that was replaced, and that is only in an earlier version.

## Decision

Send the lines removed from and added to a patient's note since about 24 hours ago, along with the note.

- Find them by comparing the note with an earlier version, not by insertion time.
- Send changed lines only, never a whole earlier version. Comments, bed numbers, patient headings and the date of the earlier version stay in Folio.
- Show the lines in the exact text before **Send**, with a warning that removed wording can include a name.
- Let the user turn changes off when condensing. Updating Interval History alone always needs them.
- Send no changes for a patient without a clear match in the earlier note, and say so.
- Mark a value in the reply that is found only in removed text.

## Rationale

- **Added text only** kept old wording in Folio, but the AI could not state a trend or see what was replaced.
- **Insertion times** are simpler, but they cannot show removed text and make a whole pasted note look new.
- **The previous day's note**, as in **Show what changed**, was offered as the starting point. The user chose a 24-hour window.
- **Added and removed lines** were chosen by the user.

## Consequences

- Wording the user deleted can now leave the browser, including a name removed to de-identify the note. Folio warns about this but does not detect names.
- Changes are sent by default. The choice to leave them out is remembered on the device.
- Removed text can be a correction, not an event. The rules tell the AI not to report it as stopped or resolved, but Folio cannot check that. The user must read each result.
- The version compared can be older or newer than 24 hours, so the dialog names it.
- The rest of ADR-0002 still applies: the user's own key, two services, nothing sent before **Send**, and de-identified text only.
- Real replies, Safari and a physical iPad were untested when this was adopted.

Design: [Recent changes in Condense with AI](../superpowers/specs/2026-12-29-ai-recent-changes-design.md). Code: [ai-notes.js](../../ai-notes.js), [editor.js](../../editor.js).
