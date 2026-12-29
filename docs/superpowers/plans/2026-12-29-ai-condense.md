# Condense with AI Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Condense chosen patients' notes with Claude or OpenAI, review them beside the original, then copy or replace.

**Architecture:** `ai-notes.js` turns a patient's note into labelled plain text, compares values, and builds the replacement. `ai-service.js` holds the rules, the reply shape and one request function for each provider. `ai-view.js` draws the dialog. `editor.js` opens it and applies a replacement.

**Tech Stack:** Existing only: vanilla JS modules, Tiptap/ProseMirror, esbuild, Python Playwright. Requests use `fetch`.

**Spec:** `docs/superpowers/specs/2026-12-29-ai-condense-design.md`

## Global Constraints

- No new runtime dependency. Build targets stay `safari16.4` and `chrome110`.
- `connect-src` lists the two API hosts only. No request before **Send**.
- No key or note text in logs, storage (except a remembered key), backups or exports.
- Tests use fictional notes and intercepted requests. They never contact a real service.

## Review Focus

Each line is pinned in the `condense_ai` scenario.

1. Comments, headings, other patients and room labels never reach the request.
2. A changed, missing or invented number, unit or comparison is flagged.
3. Replacing one of two patients with the same bed leaves the other alone.
4. Carried-forward status survives a replacement. One undo restores everything.
5. Cut-off, refused, malformed and unreachable replies change nothing.

### Task 1: Failing scenario

- [x] Add `condense_ai` to `test_editor.py` with intercepted replies. See it fail on the missing menu option.

### Task 2: Notes, requests and dialog

**Files:** Create `ai-notes.js`, `ai-service.js`, `ai-view.js`. Modify `formatted.js`, `rounds-paste.js` and `condensed-view.js` (exports), `editor.js`, `rounding.js`, `editor.css`, `page.html`.

**Interfaces:**
- `readSources(doc) → [{bed,label,text,sections:[{key,text}],parts,marked,styled}]`, in document order
- `compareValues(source,result) → {missing,added,fewer,sourceMarks,resultMarks}`
- `complete(source,reply) → {sections:[{key,text}],kept:[key]}`
- `noteText(sections) → string`, `noteHtml(sections) → element`
- `replaceNote(tr,{from,to},source,result) → tr`
- `condense(provider,{key,model,text,signal}) → {sections,flags}`, throws `Error` with a message for the user
- `aiForm({doc,start,canReplace,onCopy,onReplace}) → {element,stop}`

- [x] Implement until the scenario passes with the other thirteen.
- [x] Look at the screenshots at 1440 px and 820 px.

### Task 3: Documentation and release files

- [x] `README.md`, `AGENTS.md`, `export.py`. Run the suite and the export.
