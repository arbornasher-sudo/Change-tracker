# ADR-0005: Send the user's own dictation to OpenAI

Date: 2026-12-30. Status: accepted. Extends [ADR-0002](ADR-0002-send-notes-to-ai-with-the-users-key.md) to audio.

## Context

Typing on rounds is slow. The user asked for audio notes for each patient, turned into text. Folio has no server, and until now only text left the browser.

## Decision

Record the user's own dictation in Folio and send it to OpenAI for transcription with the user's own key.

- Recording sends nothing. A recording leaves only when the user chooses to transcribe it. **Sort into sections** is a separate request with the dictated text alone.
- Tie a recording to the document and the patient heading's stable ID, not the bed.
- Keep audio in a separate database, `folio-audio`, written every few seconds. Leave it out of backups, exports and print. Delete it once its text is in a saved note.
- The rule stays de-identified speech only. The recording bar says so.
- Conversations at the bedside are not covered. They are identifiable, need others' agreement, and need a separate decision (ADR-0006).

## Rationale

- **The browser's own speech recognition** sends audio to a company that depends on the browser, and varies on iPad.
- **A speech model inside Folio** is the most private, but needs a large download and would be slow on an iPad.
- **The iPad keyboard's dictation** keeps no audio to check against and cannot sort by section.
- **OpenAI** already receives text from Folio, so no new company is added.
- **A separate database**, because raising the version of the notes database would stop older copies of Folio from opening the notes.

## Consequences

- A voice can identify the speaker, and a spoken name cannot be hidden before sending. Folio warns but cannot detect it.
- Speech recognition can mishear a dose or drug name fluently. Folio lists numbers and doses to listen to again. It does not check drug names, so the user must.
- Audio is stored without encryption until it is used or deleted.
- Transcribing needs an OpenAI key even if the user runs skills with Claude.
- Safari may refuse the microphone when Folio is opened as a file.
- Real transcription, Safari and a physical iPad were untested when this was adopted.

Plan: [Patient entry, skills and audio](../superpowers/plans/2026-12-30-patients-skills-audio.md). Code: [audio-store.js](../../audio-store.js), [audio-notes.js](../../audio-notes.js), [audio-view.js](../../audio-view.js), [ai-service.js](../../ai-service.js).
