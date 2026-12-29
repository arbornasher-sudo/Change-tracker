# Export formatted text

Status: approved by the user on 2026-12-29

## Why

The user wants rounds notes as formatted text for use elsewhere, taken to be Epic, email or Word. Print and Download HTML keep the on-screen layout. The user asked for section titles in bold capitals, followed by the section text in prose, except Neuro.

## What the user sees

In a rounds document, **Document options** gains **Export formatted text**. It opens a preview with a patient picker and four choices: **Copy formatted text**, **Word (.docx)**, **Rich text (.rtf)** and **Web page (.html)**.

```
Bed 04 · Postoperative monitoring        (bold)
Day 2 after surgery. Independent at baseline.

NEURO                                    (bold)
# Postoperative exam
Awake and oriented. Speech clear.
– Exam unchanged from prior shift.

RESP                                     (bold)
Comfortable on room air. Up in chair this morning.
```

## Rules

- **Prose:** the user's own words, joined. Paragraphs join with a period where one is missing, bullets with semicolons. No rewriting: Folio is offline and has no AI. Tables stay tables. Checkboxes keep ☐ or ☑.
- **Neuro:** every line, bullet and indent stays as written.
- **Titles:** dispo and review flags get the same bold, underlined capital titles as other sections.
- **Empty sections:** one "Nothing written" line per patient, as in Condensed PDF.
- **Formatting:** bold, italics, underline, strikethrough, color and highlights carry over.
- **Left out:** comments, edit times, carried-forward and seen marks. Room labels stay, as in other exports.
- **Safety check:** each output is read back and compared with the note. If words or checkboxes differ, nothing is copied or downloaded and the dialog says so.

## Constraints

Offline, under the existing content security policy, with no new runtime dependency. The note is never changed and nothing is stored. Rounds documents only.

## Approaches

1. **One cleaned model of the note, with a small writer for each format.** The preview, copy and files cannot disagree, and one check covers them all. **Chosen**, as part of the approved design.
2. **Rename an HTML file to .doc.** Smallest build, but Word warns on opening and tablets often refuse it.
3. **Bundle a Word library.** More features than needed, and it would add hundreds of kilobytes to a single-file app.

## Calls made while building, for the user to check

- Sub-bullets go in parentheses after their parent, so they are not mistaken for separate points. Numbered items keep their numbers.
- Lines typed with a leading dash or bullet join with semicolons, like a real list. A typed • is removed. A typed dash stays, because it can mean minus or "negative for".
- Text colors too light to read on a white page are exported in the default color.
- No period is added after a line that ends in a comma, colon, dash or other joining mark.
- Text typed into a section heading after a colon, such as "Neuro: stable", becomes section text.
- Text above the first patient stays as written and can be left out in the patient picker.
- Files start with the document title. The copied text does not, since it is usually pasted into another note.

## Added later: a shorter export

The user asked for an export with only the patient's room and name, summary and interval events. It is a **Contents** choice in the same dialog, so it has the same formats, patient picker and safety check. Calls made while building:

- The dialog always opens on **Full note**, so a short export is never made by accident. The title and file name of a short one end in "Summary and interval history".
- Text above the first patient is left out.
- An empty interval history is listed as "Nothing written".
- A heading typed by hand, such as "Plan", ends the summary or interval history. One that names the interval history starts it.
- "Interval events" is now also recognized as Interval history when a list is pasted.
