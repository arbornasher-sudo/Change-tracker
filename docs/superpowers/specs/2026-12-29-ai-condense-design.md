# Condense notes with AI

Status: approach and design approved by the user on 2026-12-29. [Recent changes](2026-12-29-ai-recent-changes-design.md) later changed what is sent and which titles are bold.

## Why

The user already condenses Neuro ICU notes in Claude with a saved set of rules, and wants to do it inside Folio with Claude or OpenAI ("Codex"). The rules come from the user's `nicu-note-condenser` skill. The original conversation was not available.

## What the user sees

In a rounds document, **Document options** gains **Condense with AI**.

1. **Before sending.** Choose Claude or OpenAI, a model, an API key and which patients to include. The exact text to be sent is shown with its destination. Nothing is sent until **Send** is pressed.
2. **Review.** Each patient has the original and the condensed note side by side, with a check of the values and up to three points to check.
3. **Use.** Copy the condensed note, or replace that patient's note. One Undo reverses a replacement and the original stays in History.

## Rules

- **Sent:** only the chosen patients' note text and the condensing rules, one request for each patient so notes cannot mix. Bed and patient headings, comments, edit times, room links and history stay in Folio.
- **Struck-out text** is sent marked as struck out, so it is never read as current.
- **Value check:** every number, dose unit, comparison such as `<160`, checkbox and `***` in the result must be in the original, and the reverse. Differences are highlighted. Values that appear a different number of times are underlined. This does not check wording, so the user still reviews each note.
- **Missing sections:** if a section with text does not come back, its original text is kept and named in a warning.
- **Heading text:** anything typed in a section heading beyond its name, such as "Resp: PEEP 5", is sent with the section. After a replacement the heading holds only the name.
- **Replacing** keeps the patient heading, the section headings and any carried-forward or seen status, since condensing is not a clinical review. Comments and room links in that note are removed, with a warning first.
- **Key:** kept in memory until the page closes or reloads. **Remember on this device** stores it in localStorage. It is never in a document, backup or export.
- **Failure:** nothing in the note changes. The message says what to do, and **Try again** repeats one patient.

## Constraints

- De-identified text only, as in the rest of Folio.
- The content security policy allows connections to `api.anthropic.com` and `api.openai.com` and nowhere else.
- Everything else keeps working offline. No request is made at any other time.
- Replies are untrusted: checked against a fixed shape and inserted as text only.
- OpenAI requests use `store: false`.

## Approaches

1. **The user's own API key, called from the browser.** Works from the website, a local file and a tablet, and keeps review inside Folio. Billed per use, and the key sits in the browser. **Chosen by the user.**
2. **Copy and paste through the Claude or ChatGPT app.** Folio stays offline and uses an existing subscription, but takes more steps.
3. **A helper on the user's computer running Claude Code or Codex.** Could use subscriptions, but needs setup and does not run on a tablet by itself.

## Calls made while building, for the user to check

- Direct requests instead of the vendors' code libraries, which would add about 840 KB to a 636 KB file for one request each.
- Default models are Claude Opus 5.6 and GPT-6.3 Astra. A cheaper one is offered for each.
- The dialog starts with one patient selected, the one at the cursor, so a whole list is never sent by accident.
- If Claude's safety check declines a note, the request allows one retry on the model Anthropic recommends.
- Condensed text gets the time it was inserted, like a paste, so an active Timed edits style applies to it.
- The reply comes back as separate sections, so **Replace** can put each one under its own heading.
