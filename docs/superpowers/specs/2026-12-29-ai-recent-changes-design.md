# Recent changes in Condense with AI

Status: options chosen by the user on 2026-12-29. Extends [Condense notes with AI](2026-12-29-ai-condense-design.md).

## Why

The AI saw only the current note, so it could shorten Interval History but not update it. A paragraph carried over from yesterday stayed yesterday's. Copied text also had only some section names in bold.

## Chosen by the user

- **Both tasks.** *Condense note* also updates Interval History from the changes. *Update Interval History* rewrites that section only and leaves every other one as written.
- **24 hours** is the window for recent changes.
- **Added and removed wording** is sent, for changed lines only. It is part of the exact text shown before **Send**. A checkbox leaves it out when condensing.
- **Bold** for every section name and `# Problem` line, on screen and when copied. This replaces the earlier rule that kept Interval History, L/D/A, Dispo and problem lines plain.

## How recent changes are found

Insertion times cannot show removed text, and they make a whole pasted note look new. So the note is compared with how it stood 24 hours ago:

1. The last version of this document that is at least 24 hours old and has patients.
2. Otherwise the same from an earlier rounds document, newest first. This covers **Copy rounds for today**.
3. Otherwise the oldest version of this document that has patients.

The dialog names the version used, since it can be older or newer than 24 hours. Its date is not sent.

- Patients are paired by the rules of **Show what changed**. An unclear match sends no changes, and the dialog says so.
- Both sides are read the same way as the note that is sent, so struck-out text and checkboxes keep their marks and comments stay out.

## Rules for the AI

- Removed text is not an event by itself, since it may be a correction or tidying. It must not be reported as stopped or resolved unless the note says so.
- A trend needs both values, one removed and one added, for the same item.
- Removed text is never used as current status, or outside Interval History.
- If there are no relevant events, *Update Interval History* says so and changes nothing. It never writes "no events".

## Value check

- A value in the result that is only in removed text gets its own mark and message, so an old value is not mistaken for a current one.
- Interval History repeats values from other sections. Extra copies there are not listed, but fewer copies anywhere still are.
- *Update Interval History* is checked against the whole note and its changes. Missing events are not checked, and the dialog says so.

## Privacy

This changes the earlier rule that history never leaves Folio. Removed wording can include a name that was taken out to de-identify the note, so the dialog says to check for that.
