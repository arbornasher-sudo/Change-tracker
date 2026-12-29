# Condensed Rounds PDF Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a rounds document print or save as a PDF with many patients per page, adjustable settings, an exact preview and no missing text.

**Architecture:** `condensed.js` turns the note into clean blocks, fills fixed-size page boxes with them, and checks the result against the note. `condensed-view.js` draws the settings dialog and scaled preview. `editor.js` only opens the dialog. The page boxes live in a new `#condensedPages` element, off screen while measuring and the only thing printed.

**Tech Stack:** Existing only: vanilla JS modules, Tiptap/ProseMirror 3.35.2, esbuild, Python Playwright.

**Spec:** `docs/superpowers/specs/2026-12-29-condensed-pdf-design.md`

## Global Constraints

- Offline, in the browser, under the existing content security policy. No new runtime dependency.
- The note is never changed. No note text in storage.
- Settings hold layout choices only, in localStorage key `folio.condensed`, never in backups.
- No comment text or private attributes in the page markup. Room labels stay.
- Never clip or shrink text to make it fit. Never print a condensed version that fails the completeness check.
- **Print / Save as PDF**, **Handoff sheet** and **Download HTML** keep their current output.
- Defaults: 8 pt, 2 columns, Tight, Full color, Letter, Keep patients together off, all patients.
- Build targets stay `safari16.4` and `chrome110`. Use fictional examples only.
- Edit sources, then run `npm run build`. Commit the rebuilt `index.html` with its sources.

## Review Focus

Each line is pinned by a named test in the task shown.

1. A single paragraph longer than a whole page: it continues across columns with no words lost (Task 3).
2. Text typed into a section heading, such as "Neuro: stable", with nothing below it: printed as text, never listed under "Nothing written" (Task 2).
3. Two patients with the same bed: each keeps its own text, and choosing one does not choose the other (Tasks 2 and 4).
4. A wide table or long unbroken string in 3 columns at 11 pt: it wraps inside its column (Task 4).
5. A rounds document with no text yet: a message, not a blank page (Task 2).

## Setup

In this cloud environment Chromium is preinstalled and `playwright install` must not be run. Create the virtual environment in the scratchpad with `pip install -r requirements-dev.txt`. If that Playwright version cannot find the browser, pass `executable_path='/opt/pw-browsers/chromium'` from a local wrapper, not from `test_editor.py`. WebKit is not installed here. Report WebKit as not run unless an environment with it is used.

Before Task 2, run the existing Chromium suite once and record the result as the baseline.

---

### Task 1: iPad page test

**Files:** Create `ipad-test.html` (temporary). Modify `vercel.json` (temporary: also copy the file into `dist/`).

**Interfaces:** Produces the values of `paperSizes` used in Task 2.

- [ ] **Step 1:** Build a self-contained page with fictional text and two buttons, **Test A** and **Test B**. Each shows three page boxes and calls `window.print()`. Every box has a border, a mark in each corner, "Page n of 3", a 5-inch ruler and a paragraph at 8 pt. Page CSS is `@page{size:letter;margin:.5in}`. Test A boxes are 7.5 × 9.9 in. Test B boxes are 7 × 9.2 in.
- [ ] **Step 2:** Confirm both give a 3-page PDF in Chromium.
- [ ] **Step 3:** Commit, push, and give the user `ipad-test.html` on the branch's preview site. Ask them to save both to Notability and report, for each: number of pages, whether all four corner marks show, and whether the 8 pt text is readable.
- [ ] **Step 4:** Stop until they answer. Then choose:

| Result | `paperSizes` (inches, inside the margins) |
| --- | --- |
| A gives 3 complete pages | Letter 7.5 × 9.9, A4 7.27 × 10.59 |
| Only B does | Letter 7 × 9.2, A4 6.77 × 9.89 |
| Neither does | Stop. Return to the user with the findings before building further. |

- [ ] **Step 5:** Delete `ipad-test.html`, restore `vercel.json`, record the result under "Main risk" in the spec, and commit.

---

### Task 2: Condensed pages with default settings

**Files:**
- Create: `condensed.js`, `condensed-view.js`
- Modify: `page.html` (add `<div id="condensedPages"></div>` after `#printSheet`), `editor.js` (Document options menu, dialog close), `editor.css`, `export.py` (file list)
- Test: `test_editor.py`, new scenario `condensed`, added to `scenarios`

**Interfaces:**
- Produces, from `condensed.js`:
  - `paperSizes: {letter:{width,height}, a4:{width,height}}` in inches
  - `defaults = {size:8, columns:2, spacing:'tight', color:'full', paper:'letter', together:false}`
  - `readNote(doc): {general:Block[], patients:{bed,label,heading:Element,blocks:Block[],source:string}[], generalSource:string}` where `Block = {el:Element, keep:boolean}`. `keep` means it must not end a column.
  - `layOut(container, note, {title,date}, settings, chosen:Set<number>): number` returns the page count. Throws `Error('Does not fit')` if a block cannot be placed.
  - `complete(container, note, chosen): boolean`
- Produces, from `condensed-view.js`: `condensedForm({doc,title,date,container,onFull}): {element, stop()}`. `stop()` empties the container and removes the body class and page style.
- Consumes: `outline` conventions in `compare.js` (`bandName`, `dispoText`), `headingRoom`, `roomRanges`.

**Markup the tests rely on:** `.sheetPage` > `.sheetColumn` + `.sheetFooter`. Each placed block has `data-note="<patient index>"` or `data-note="general"`. Text Folio adds has class `added`: continued headings, "Nothing written" lines, room labels, checkbox glyphs, the title line and footers. Section names are note text, in `.sectionName`.

- [ ] **Step 1: Write the failing test** `condensed(browser,width)`, using `start`, `seed` and an `option('Condensed PDF')` helper as in `handoff`. Cover, with the sample note:

```python
pages, dialog = page.locator('#condensedPages .sheetPage'), page.locator('dialog')
option('Condensed PDF')
expect(dialog.get_by_role('status')).to_have_text('1 page')
expect(pages).to_have_count(1)
expect(pages.locator('.patientName')).to_have_text(['Bed 04 Postoperative monitoring','Bed 07 Seizure monitoring','Bed 09 Stroke observation'])
expect(pages.locator('.nothing').nth(0)).to_have_text(
    'Nothing written: Cardio/Vasc, Resp, Renal/GU, GI, Endo, Heme, ID/Infect, Lines/Drains/Airway')
expect(pages.locator('.nothing').nth(1)).to_contain_text('Review flags')
expect(pages.locator('.sheetFooter')).to_contain_text('Page 1 of 1')
```

Then seed purpose-built notes and assert:
  - `test: privacy` with a comment "Private remark" and a room link: `#condensedPages` inner HTML contains neither "Private remark" nor `data-comment`, `data-message`, `data-patient-id`, `data-carried`, `data-seen` or `<time`. The room label `[Bed 07]` is present.
  - `test: typed headings`: "Neuro: stable" with nothing below appears as a section name, and not in `.nothing`.
  - `test: repeated beds`: two "Bed 04" patients with "Alpha text" and "Beta text" have different `data-note` values holding only their own text.
  - `test: general`: text above the first patient comes first, before any `.patientName`.
  - `test: empty`: an empty rounds document shows "There is nothing to print yet" and no Print button.
  - `test: missing text`: replace `window.print` with a counter, remove one block from `#condensedPages`, click **Print / Save as PDF**. The counter stays 0, the dialog shows "Some text did not fit this layout" and **Print full notes**, and the Print button is hidden.
  - `test: print`: with print media, only `#condensedPages` is visible. After Close, `.tiptap` prints and `#condensedPages` is empty. In Chromium the PDF has as many pages as the preview.
  - `test: unchanged`: `saved_notes(page)` is equal before and after. A Personal document has no **Condensed PDF** option. A version opened from History condenses that version. One-patient view still gives every patient.

- [ ] **Step 2:** Run `npm run build && python3 test_editor.py chromium`. Expected: `condensed` fails because the **Condensed PDF** button does not exist.
- [ ] **Step 3: Implement `readNote`.** Serialize top-level nodes with `DOMSerializer`. Unwrap `time` and comment spans, add ` [Bed n]` after a room link (or ` [Reassign]` if its patient is gone), replace task checkboxes with ☑ or ☐, and keep no `data-` attributes from the note. Rules:
  - The section name goes at the start of its first paragraph. Before a list or table it is its own block with `keep`.
  - A section is empty only if it has no text, checkbox or table and its heading text equals `bandName(band)`, ignoring case. Dispo is empty when `dispoText` is empty and nothing follows it.
  - Empty names go in one `.nothing` line at the end of the patient, in note order. An empty summary and blank paragraphs are dropped.
  - `source` comes from the ProseMirror nodes, not from the serialized elements: heading and node text in order, without the empty sections. It keeps the check independent of the drawing code.
- [ ] **Step 4: Implement `layOut` and `complete`.** Append each block to the current column. When `scrollHeight` exceeds `clientHeight`, move it to the next column with a `.added` heading "Bed 04 · Postoperative monitoring (cont.)" if the patient already started. Splitting comes in Task 3, so a block taller than a column throws. `complete` compares, for each chosen patient and the general text, the page text without `.added` against `source`, with all whitespace removed from both, and requires that no column overflows in either direction.
- [ ] **Step 5: Implement the dialog.** Lay out into `#condensedPages`, which is off screen and invisible on screen while `body.printCondensed` is set. Show scaled clones as the preview. Set the paper with a temporary `<style>` holding `@page{size:letter;margin:.5in}`. Run `complete` after layout and again when Print is clicked. On failure, remove `printCondensed` and empty `#condensedPages`, so any print command gives the full notes. **Print full notes** closes the dialog, then calls `window.print()`. Section colors reuse the existing band colors.
- [ ] **Step 6:** Rebuild and run the Chromium suite. Expected: every scenario passes, including `condensed`.
- [ ] **Step 7:** Commit "Add condensed pages for rounds".

---

### Task 3: Long notes, lists and tables

**Files:** Modify `condensed.js`, `editor.css`. Test: `test_editor.py`.

**Interfaces:** Produces `split(el, fits: () => boolean): Element | null` in `condensed.js`. It leaves what fits in `el` and returns the remainder, or null if nothing fits.

- [ ] **Step 1: Write the failing tests** in `condensed`. Each asserts a page count above 1, a visible Print button, and that the joined text of one patient's blocks equals the seeded text:
  - `test: long paragraph`: 3,000 numbered words, partly bold and colored, in one paragraph. Every word appears once and in order, and bold words stay bold.
  - `test: long lists`: 200 numbered items continue their numbering across columns. 200 checkboxes keep their checked state. A split item shows its number or checkbox once.
  - `test: tall table`: 80 rows, plus one row taller than a page. Every cell's text is present, in its own table column.
  - `test: names stay with text`: across 40 patients of varied length, no column's last block is a `.patientName`, `.sectionName` block or subheading, and every column that starts mid-patient begins with that patient's "(cont.)" heading.
  - `test: 30 patients` with every section filled: opening takes under 1 second in Chromium, measured in the page.
- [ ] **Step 2:** Run them. Expected: "Some text did not fit this layout" for the long content.
- [ ] **Step 3: Implement `split`** by moving children from the end into a shallow copy until the rest fits, then repeating inside the child at the boundary. In a text node, find the last word that fits by binary search and break only at whitespace. Rules the tests do not show:
  - Leave at least one word of text beside a section name, or move the whole block.
  - A continued ordered list sets `start`. A continued item has no marker.
  - Tables break between rows and drop stored column widths. Only a row taller than an empty column is split: split each cell on its own with the others emptied, then put the remainders in one new row.
  - When moving to a new column, take any trailing `keep` blocks along.
  - If an empty column still cannot hold one word or row, throw `Error('Does not fit')`.
- [ ] **Step 4:** Rebuild and run the Chromium suite. Expected: all pass.
- [ ] **Step 5:** Commit "Split long notes across condensed columns".

---

### Task 4: Settings and patient choice

**Files:** Modify `condensed.js`, `condensed-view.js`, `storage.js` (export the existing safe `local` helper), `editor.css`. Test: `test_editor.py`.

**Interfaces:** Produces `readSettings(text: string | null): settings`, which copies known fields with allowed values and uses the default for anything else. Allowed: `size` 7 to 11 in 0.5 steps; `columns` 1, 2, 3; `spacing` `tight|normal|open`; `color` `full|light|mono`; `paper` `letter|a4`; `together` boolean.

- [ ] **Step 1: Write the failing tests:**
  - `test: each setting`: with 12 full patients, 11 pt gives more pages than 7 pt, and Open more than Tight. Column counts of 1, 2 and 3 show that many `.sheetColumn` per page. All text is still present after each change.
  - `test: limits`: the size buttons stop at 7 pt and 11 pt. At 3 columns and 11 pt, a six-column table and a 300-character unbroken string stay inside their column and the Print button is shown.
  - `test: together`: with it on, no patient who fits in one column has a "(cont.)" heading.
  - `test: paper`: in Chromium, the PDF page count equals the preview for Letter and A4, and the PDF page size is 612 × 792 pt or 595 × 842 pt.
  - `test: color`: Light has no filled bars behind headings or section names. Black and white computes to black text everywhere and an underline on highlights. A note heading with yellow text is readable in both.
  - `test: patients`: with two "Bed 04" entries, unchecking one leaves the other. The footer says "2 of 3 patients". With none chosen, the Print button is hidden and the dialog says "Choose at least one patient". General text prints with any choice.
  - `test: remembered`: settings survive closing, reopening and reloading. The patient choice returns to All. `folio.condensed` contains no note text, and a downloaded backup does not contain the settings.
  - `test: damaged`: `folio.condensed` set to `{"size":900,"columns":"x"}` and to `not json` both open with the defaults. **Reset** restores the defaults and selects all patients.
- [ ] **Step 2:** Run them. Expected: they fail because the controls do not exist.
- [ ] **Step 3: Implement.** Labels are exactly: Text size, Columns, Spacing, Color, Paper, Keep patients together, Patients, Reset. Choices are Tight / Normal / Open, Full / Light / Black and white, Letter / A4. Line height is 1.12, 1.3 and 1.55 for the three spacings, with section gaps of 1, 3 and 6 pt. Use the existing `.timeChoice` buttons with `aria-pressed`. Controls are at least 41 px high at tablet width. Settings sit above the preview below 760 px. Changing a setting keeps keyboard focus on its control.
- [ ] **Step 4:** Rebuild and run the Chromium suite. Expected: all pass.
- [ ] **Step 5:** Commit "Add condensed PDF settings".

---

### Task 5: Documentation, full check and handoff

**Files:** Modify `README.md`, `AGENTS.md`, `index.html` (rebuild).

- [ ] **Step 1:** In `README.md`, describe **Condensed PDF** beside the current print instructions, including that the patient choice returns to All and that comments are left out. In `AGENTS.md`, add both new files to the owning-code table, `condensed` to the scenario table, and the rule that condensed pages must pass `complete` before printing. Correct the scenario count to twelve.
- [ ] **Step 2:** Run `npm test` in both browsers if WebKit is available, otherwise Chromium only and say so. Expected: twelve scenarios pass in each browser run.
- [ ] **Step 3:** Save screenshots of the dialog at 1440 px, 820 px and 390 px, and PDFs for the default, 3-column and Light settings. Inspect them for overlap, cut-off text and readability.
- [ ] **Step 4:** Run `npm run export`. Open `exports/Folio.html` in a clean profile and make a condensed PDF from it. Confirm both new files are in `exports/Folio-source.zip`.
- [ ] **Step 5:** Commit "Document the condensed PDF", push, update the draft pull request description, and ask the user to try a fictional list on their iPad with Notability.
