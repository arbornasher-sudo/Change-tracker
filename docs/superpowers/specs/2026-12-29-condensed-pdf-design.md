# Condensed rounds PDF

Status: approved by the user on 2026-12-29

## Why

The user saves the rounds list as a PDF, opens it in Notability and writes on top of the text. Sometimes they print it. Today every patient starts a new page, so the PDF has too many pages. They want many patients on a page, with all the information kept, and extensive control over the result.

In a trial with 12 fictional patients, every section filled in, today's layout took 13 pages. Condensed styling took 6 pages in one column at 9 pt, and 4 pages in two columns at 8 pt. These are guides, not promises: real notes vary in length.

## Goals

- Fit many patients on a page without leaving out any note text.
- Show the exact pages and page count before saving.
- Let the user adjust the layout, and remember the choices.
- Always make clear which patient a passage belongs to.

## Non-goals

- Creating a PDF file directly. The user still chooses Save as PDF in the print window.
- Blank margins or ruled lines for writing. The user writes on top of the text.
- Changing the full notes layout, the handoff sheet or Download HTML.
- Condensing documents that are not rounds.

## What would make this a failure

- Note text that is missing, cut off or under the wrong patient.
- A preview that differs from the saved PDF.
- Pages too cramped to read, with no way to loosen them.

## What the user sees

In a rounds document, **Document options** gains **Condensed PDF** above **Print / Save as PDF**, which keeps working as it does now. It opens a large dialog with settings beside a preview of the pages. On a narrow screen the settings sit above the preview.

```
 Condensed PDF                                        [x]
 Text size   [- 8 pt +]     +--------+--------+
 Columns     1 [2] 3        |Bed 10  |Bed 11  |
 Spacing     [Tight] ...    | ...    |(cont.) |
 Color       [Full] ...     |Bed 11  |Bed 12  |
 Paper       [Letter] A4    | ...    | ...    |
 [ ] Keep patients together +--------+--------+
 Patients    All 12  [Choose]        page 1 of 4
 Reset
 4 pages                    [Print / Save as PDF]
```

| Setting | Choices | Default |
| --- | --- | --- |
| Text size | 7 to 11 pt in half-point steps | 8 pt |
| Columns | 1, 2, 3 | 2 |
| Spacing (between lines and sections) | Tight, Normal, Open | Tight |
| Color | Full; Light (colored section names, no filled bars); Black and white | Full |
| Paper | Letter, A4 | Letter |
| Keep patients together | On, off. When on, a patient who fits in one column is not split. | Off |
| Patients | All, or a chosen set | All |

Every change updates the preview and page count. **Reset** restores the defaults. All settings except the patient choice are remembered in this browser. The patient choice returns to All each time, so nobody is left out by an old setting.

## What the pages contain

- The first page starts with the document title and date, on one compact line, then any text above the first patient.
- Patients follow in the document's bed order. Each has a heading with bed and patient label, then the summary, sections, dispo and review flags.
- A section name sits at the start of its first line, not on its own bar. Later paragraphs, lists and table rows keep their own lines.
- Sections with nothing written are gathered into one line per patient, such as "Nothing written: Endo, Heme". An empty dispo or review flags section is listed the same way. A section containing only an empty checkbox or a table is not empty.
- When a patient continues in the next column or page, the heading repeats as "Bed 11 · Seizure monitoring (cont.)".
- Every page has a footer with the title, date and "Page 2 of 4". If only some patients were chosen, it also says "8 of 12 patients".
- Bold, italic, highlights and text color are kept. Black and white changes text color to black and keeps highlights as an underline.
- Text stays selectable, as it is today.
- The separate patient index is left out, because each heading already carries the same bed and label.
- As in today's print, room labels are included. Comments, carried-forward badges and seen marks are not.

## Rules for laying out pages

- Fill the columns from top to bottom, left to right.
- Break between paragraphs, list items or table rows where possible. A longer paragraph can break between lines.
- Never leave a patient heading or section name at the bottom of a column without text after it.
- Never clip or shrink text to make it fit. Wide tables wrap within the column.
- After each layout, compare the words on the pages with the note, patient by patient and in order. Repeated headings and footers do not count. If anything differs, hide the Print button, say "Some text did not fit this layout", and offer the full notes layout. Never print a condensed version that failed this check.

## Constraints

- Everything stays offline and in the browser, under the existing content security policy. No new runtime dependency is needed.
- The note is never changed. No note text is added to storage. The settings hold layout choices only, are kept in local storage and stay out of backups. Unreadable settings fall back to the defaults.
- Building from an earlier version in History condenses that version. One-patient view does not limit the pages.
- While the dialog is open, any print command prints the condensed pages. Closing it restores normal printing. This follows the handoff sheet.
- The pages must be built from a cleaned copy of the note, with no comment text or private attributes in the markup.

## Main risk

Safari on iPad controls paper size and margins in its own print window, and may not honor what Folio asks for. That could add blank pages or scale the text. Build a bare page-fitting test first and have the user try it on their iPad with Notability before the rest is built. If margins vary, leave slack inside each page. Browser simulation cannot settle this.

Result, 2026-12-29: on the user's iPad, the larger test page (7.5 × 9.9 in on Letter with half-inch margins) gave three complete pages. Page boxes use that size, and the matching 7.27 × 10.59 in for A4. A4 was not tried on the iPad.

## Approaches

1. **Restyle what the browser prints.** Smallest build. No dependable page count, preview or repeated patient names.
2. **Folio lays out the pages itself.** Exact preview, page count and repeated names. Medium build, and needs the completeness check. **Chosen by the user**, on this recommendation.
3. **Create the PDF file directly.** One tap to a file, but the largest build: separate PDF software must redraw all formatting, tables and symbols. The layout work from approach 2 could be reused if this is wanted later.

## What the user decided

- Condense many patients to a page and keep all information.
- Writing goes on top of the text, so pages are packed tightly with no writing margin.
- Folio lays out the pages itself.

The other choices in this document are proposals for the user to check.

## Testing

Add a `condensed` scenario to `test_editor.py`, run at 1440 px Chromium and 820 px WebKit, covering:

- All text present and under the right patient, with long notes, lists, checkboxes, tables, repeated beds and text above the first patient.
- Continued headings, empty-section lines, footers and the partial-patient label.
- Each setting, remembered choices, damaged settings and Reset.
- No comment text in the page markup. Closing the dialog restores full printing. The note and its history are unchanged.
- A forced mismatch hides Print and offers the full layout.
- In Chromium, the PDF page count equals the preview count, for Letter and A4.

A list of 30 full patients should update without a noticeable stall, about one second at most.

## Left to the builder

- How text is measured and split, and how the preview is scaled.
- File layout. A new source file is expected, separate from `editor.js`. Add it to the list in `export.py` and to the tables in `AGENTS.md`.
- Exact spacing values and control styling, following `.superdesign/design-system.md`.
- README wording for the new option.
