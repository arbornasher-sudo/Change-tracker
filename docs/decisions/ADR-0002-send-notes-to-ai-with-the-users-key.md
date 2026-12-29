# ADR-0002: Send chosen notes to an AI service with the user's own key

Date: 2026-12-29. Status: accepted. Amended by [ADR-0003](ADR-0003-send-recent-changes-to-ai.md), which sends recent changes from history.

## Context

Folio had no network access. Notes stayed in the browser, and the content security policy blocked every connection. The user already shortened Neuro ICU notes in Claude with a saved set of rules and wanted to do that inside Folio, with Claude or OpenAI.

An AI model that follows those rules has to receive the note text. Folio has no server, runs as a local file or from a website, and is used on a tablet. It is for de-identified notes only.

## Decision

Let the browser send chosen notes straight to Anthropic or OpenAI, using the user's own API key. This is the only feature that uses the network.

- Show the exact text first and send nothing until **Send** is pressed.
- Allow connections to `api.anthropic.com` and `api.openai.com` only.
- Leave out bed numbers, patient headings, comments and history.
- Keep the key in memory unless the user chooses to remember it on the device. Never put it in documents, backups or exports.
- Treat a reply as a draft. Mark values that differ and leave the note alone until the user replaces it.

## Rationale

- **Copy and paste through the Claude or ChatGPT app** kept Folio offline and used an existing subscription, but took more steps and moved the review out of Folio.
- **A helper on the user's computer** could have used Claude Code or Codex, but it needed setup and does not run on a tablet by itself.
- **The user's own key** works from every place Folio runs, needs no Folio server and keeps the review beside the note. The user chose this one.

## Consequences

- Folio can no longer promise that notes never leave the browser. Everything else still works offline.
- Text that was sent cannot be recalled. Both services can keep requests, usually for about 30 days and longer if flagged. Names typed inside a note are sent, and Folio does not detect them.
- Identifiable patient information stays out of scope. Using it would need a signed agreement with the service, the right account settings and a new decision.
- A remembered key is stored without encryption, so it does not belong on a shared computer. Use is billed to the user's API account.
- The value check covers numbers, dose units, comparisons, checkboxes and `***`. It cannot catch a change in wording, so the user must read each note.
- The services can change or retire models and request formats, which would need a Folio update.
- Another service, or any other feature that sends data, needs its own decision and a change to the content security policy.
- A real reply, Safari and a physical iPad were untested when this was adopted.

Design: [Condense notes with AI](../superpowers/specs/2026-12-29-ai-condense-design.md). Code: [ai-service.js](../../ai-service.js), [ai-view.js](../../ai-view.js).
