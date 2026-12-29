# Formatted Export Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Copy or download rounds as formatted text with bold capital section titles, prose sections and an unchanged Neuro section.

**Architecture:** `formatted.js` turns the note into plain blocks of styled runs, applies the prose rules, and checks the blocks against the note. `formatted-files.js` writes those blocks as HTML, RTF, DOCX and plain text, and reads each one back. `formatted-view.js` draws the dialog. `editor.js` only opens it.

**Tech Stack:** Existing only: vanilla JS modules, Tiptap/ProseMirror 3.35.2, esbuild, Python Playwright.

**Spec:** `docs/superpowers/specs/2026-12-29-formatted-export-design.md`

## Global Constraints

- Offline, under the existing content security policy. No new runtime dependency.
- The note is never changed. No note text in storage.
- No comment text, timestamps or private attributes in any output.
- Nothing is copied or downloaded if the output fails its check.
- Condensed PDF, Handoff sheet and Download HTML keep their current output.
- Build targets stay `safari16.4` and `chrome110`. Fictional examples only.

## Review Focus

Each line is pinned in the `formatted` scenario.

1. Lines ending in a comma, colon, "2+" or "5/5-": joined without a misleading mark.
2. Sub-bullets and numbered lists in prose: still tied to their parent point.
3. Accents, symbols, emoji, braces, backslashes and `<`/`&` in RTF and DOCX: unchanged after reading back.
4. Tables with merged cells, and tables inside cells: valid files with all text.
5. Two patients with the same bed: choosing one does not export the other.

### Task 1: Blocks and prose rules

**Files:** Create `formatted.js`. Modify `condensed.js` (export the grouping it already does as `noteParts(doc)`).

**Interfaces:**
- `noteParts(doc) → {beds, groups:[{node,room,parts:[{band,name,nodes,filled,bare}],nothing}]}`
- `readFormatted(doc) → {general, patients:[{bed,label,blocks,source,boxes}]}`
- Block: `{type:'patient'|'title'|'line', runs, indent?, marker?}` or `{type:'table', columns, rows:[[{column,colspan,rowspan,blocks}|{column,colspan,covered}]]}`
- Run: `{text,bold,italic,underline,strike,code,color,highlight,added,dropped,box}`. `added` is text Folio adds. `dropped` is in the note but not written, such as a typed bullet.
- `faithful(entry) → boolean`: runs without `added`, plus `dropped`, equal the note's text ignoring spaces and case.

- [x] Add `formatted` to `test_editor.py` with the approved example, the joining rules and the Review Focus cases. Run it and see it fail on the missing menu option.
- [x] Implement, keeping the `condensed` scenario green.

### Task 2: Writers and dialog

**Files:** Create `formatted-files.js`, `formatted-view.js`. Modify `condensed-view.js` (share the patient picker), `editor.js` (menu option, shared `copyRich`), `editor.css`.

**Interfaces:**
- `toHtml(blocks) → DocumentFragment`, `toPage(blocks,title) → string`, `toRtf(blocks,title) → string`, `toDocx(blocks,title) → Uint8Array`, `toText(blocks) → string`. Each throws if reading its output back does not give the same text.
- `formattedForm({doc,title,onCopy(html,text) → boolean,onFile(content,type,extension)}) → {element,update}`

- [x] Extend the scenario: read the downloaded files back with Python's `zipfile` and `xml`, check privacy, refusal on a mismatch, patient choice and an empty note. See it fail, then implement.
- [x] Open the DOCX and RTF in LibreOffice and look at the pages.

### Task 3: Documentation and release files

**Files:** Modify `README.md`, `AGENTS.md`, `export.py`.

- [x] Add the new sources to `export.py` and the tables in `AGENTS.md`, describe the option in `README.md`, rebuild, run the full Chromium suite, run the export, and open the exported file.
