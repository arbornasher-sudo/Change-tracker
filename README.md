# Folio

Folio is an offline rich text editor for personal writing and Neuro ICU rounding notes on desktops and tablets. It runs as a single HTML file with fictional examples. It has no account, server, or sync service. Two optional features, **AI skills** and **transcribing a dictation**, use the internet and your own API key. AI skills include **Condense note** and instructions you save yourself.

## Open the app

Open `Folio.html` in a current desktop browser. In the source ZIP, extract the `Folio` folder first and open `index.html`. Both run without a build or internet connection. On a tablet, use a browser that runs the HTML and JavaScript, since some file viewers only preview documents.

If Folio is hosted at an HTTPS address, open it in Safari on an iPad and choose **Add to Home Screen**. It then opens full screen with its own icon, and the notes are the same ones the browser holds for that address. A file opened from disk cannot be installed that way. Use it in the browser instead.

**Use fictional or de-identified text only.** Folio saves notes, comments and prior versions in browser storage without app-level encryption. Check for **Saved locally** before leaving. A new file path, browser, device or private window can have a separate workspace. Keep your existing file and browser profile if you need to return to existing notes.

## Set up your workspace

- Choose **Appearance** in the sidebar to follow the system theme or choose Light or Dark. Choose an accent, page density and width, note font, text size (14–24 px), and line spacing. Rounds also have section label and color options. Changes apply immediately and stay in this browser. **Reset appearance** restores the defaults. These settings leave printouts, exports and saved text unchanged. **Focus mode** hides the sidebar and formatting bar. Press Escape or use the same button to return.
- Use **Document options → Pin document** to keep the active document above the folders. Search with **Cmd/Ctrl + K**, then narrow the results by folder and type. Choose a text match to select it in the note. Use the arrows above the page to move through matches.
- Open **Commands** from Document options or press **Cmd/Ctrl + Shift + P**. Type part of an action, room or patient heading and press Enter for the first result. A browser may reserve this shortcut.
- **More formatting** contains tables, strikethrough and snippets. On small screens it also contains the controls that no longer fit across the toolbar.
- **Export** opens the print and download choices. Rounds documents also offer handoff, condensed PDF and formatted text in this menu.

## Templates and snippets

Choose **Templates & snippets** in the sidebar. **Writing** templates create a new document with a blank paragraph below each heading you enter. **Rounds** templates let you choose which clinical sections to include. They always include a summary, Dispo and Review flags. They store only the name you give the template and the section choices. Use a generic name. Choose a template to start a document, or use **New document → From template**.

Use the up and down arrows to set section order. The section choices and order apply to blank patients added manually or from a roster. Pasted notes with content keep their own sections. Copying rounds for today carries the template forward. Deleting a template leaves existing documents alone.

Search inside a library tab by name, snippet text or section heading. Use the pencil to edit or rename an entry, or the copy icon to make a variation. Edits apply to future uses. Existing documents keep their layout and text.

Choose **Snippets → New snippet** for reusable plain text. Type `/` at the start of a paragraph to find a snippet. Press Enter to insert the first match, select **Insert /** for a literal slash or press Escape to cancel. You can also insert snippets through More formatting. An insertion takes one Undo to reverse. Templates and snippets are stored locally without encryption and are included in backups.

### Fill in a snippet

Use **Add field** to insert a prompt, then type its name over the selected text. For example, save this snippet and select it from the library.

```text
{{date}} at {{time}}
Discussed {{Topic}} with the team.
Next step for {{Topic}} — {{Action}}
```

Folio asks for Topic and Action once each. Matching fields use the same answer, including when it contains symbols. The lowercase fields `{{date}}` and `{{time}}` use your local clock when you open the form. Preview the text, then choose **Insert snippet**. **Insert as written** keeps the braces and field names. Answers become part of the note and its history. The reusable snippet stays unchanged.

## Try a rounding list

Choose **New document → New rounds** and paste the following fictional text into the list field.

```text
H22-10 Example
Neuro: Example ten
1200 mL
1234 Sample
Resp: Example four
G20-3 Demo
Interval history: Example three
H22-2 Test
Neuro: Example two
```

Expect four patients, ordered 1234, G20-3, H22-2 and H22-10. The measurement stays with Example ten. Use **Patient list** to search for a room and jump to a section. Review detected boundaries and repeated rooms before relying on the result. The parser uses text patterns and can misclassify ambiguous lines.

Tick the box beside a patient, in the sidebar or under **Attested** in **Patient list**, once your attestation is done in Epic. The tick is your own reminder and has no connection to Epic. It stays until you clear it or change the patient's heading. **Copy rounds for today** starts with every box empty. Printed, copied and downloaded notes leave ticks out.

The sidebar uses a green ring for seen patients and an amber dot for outstanding items or sections. A seen patient can still have outstanding work.

**Task center** groups tasks, placeholders, review flags and carried sections by patient. Search by bed, heading, section or item text. Filter by item type to see checklist tasks, placeholders or review flags. Items with several labels appear once. **Clear filters** brings back the current tab’s full list. Bulk review is unavailable during filtering. Use a checkbox to complete a task or the check button beside a carried section to mark it reviewed. Selecting the text takes you to its source. Navigation never marks a patient seen or a section reviewed.

Use **Task center → Add task** or run **Add task** from Commands. Check the patient and section, especially if a bed appears twice. Folio proposes the current patient during rounding and the Review flags section where available. Adding a task appends a checklist item to the selected section, opens that section and takes one Undo to reverse. Like typing, adding a task to a carried section clears its review label. Tasks are note content and may appear in exports.

Choose **Sections** to expand or collapse all clinical sections. The chevron on a heading controls just that section. Use **Choose sections** to save which sections should stay expanded across patients. You can keep sections with open items or pending review visible too. Use **Expand my sections** to reapply the saved choices or **Show pending work** for just the sections that need attention. Both leave summaries and Dispo visible. Folio remembers these choices in this browser and starts each newly opened note expanded. Folding changes only the view. Printing and downloading still include folded content.

Choose **Open items** above the note to see unchecked tasks, `***` placeholders and review flags for every patient in room order. Choose an item to go to it.

### Add patients from any text

Paste or type into **Paste patient list**, then choose **Add from text** for typed text. The room can come first (`H22-3 67M aSAH`), last (`Example 1234`) or in parentheses (`Example (H22-3)`). Several labels on one line, Markdown headings and bold, and names such as FEN/GI, Pulmonary/Vent and Infectious are read as sections. A label Folio does not know, such as MSK/Skin, stays where it was typed.

If a line may or may not start a patient, **Check patients** opens before anything is added. For each marked line choose **A new patient** or keep it in the note above, and correct the bed or heading. A repeated bed is pointed out and never merged. **Update from a new list** asks the same questions.

Typed `•` bullets, `[ ]` and `[x]` boxes become real lists, and `# Problem` lines become bold. A typed dash stays as it is, since `- fever` can mean "no fever". **Document options → Tidy formatting** does the same for notes you already have. It changes one patient while rounding and every patient otherwise. Typed section names become headings only in a note that has none. Words, comments, room links and times stay, and one Undo reverses it.

## Find a patient or task

- While you edit, the header shows the patient at the visible cursor. When you scroll past a patient heading, it follows the note at the top of the page if the cursor is off screen. Choose the name in the header to open that patient's sections. The sidebar highlights the same patient. An amber number counts open items.
- In **Patient list**, choose **Unseen**, **Open items**, **To review** or **Repeated beds**. Each count is a number of patients. A repeated bed can have more than one note. Check the heading before editing or removing one.
- Search within the filtered list by room or patient. Press **Enter** to open a single match. With several matches, press the down arrow to focus the first, use the arrow keys to move, then press **Enter**. **Clear filters** brings back everyone when there are no matches.
- Choose a patient's section count to open the section links. Choose an open item or review count to see that patient's work in **Task center**. Following a link takes you to the original text. It leaves the item open and the review status unchanged.
- **Task center** has **All**, **Open items**, **To review**, **Carried 3+ days** and **Repeated text**. **Carried 3+ days** lists sections brought forward three or more days ago that still wait for review, with the number of days. **Repeated text** lists a block of text that appears word for word under two or more patients, which is often a paste into the wrong note. Each copy can be opened from the list. Folio shows these and changes nothing on its own. Search by bed, section or text, and choose **Add task** to add an unchecked item to a section.

## Mark consults

Choose **Consult** beside a patient in **Patient list**, or in the rounding bar. The word then shows under the patient's name in the sidebar, in **Patient list** and in the rounding bar, and **Patient list → Consults** shows only those patients. Choose it again to remove the mark. One Undo reverses either. The mark follows the patient through sorting, a bed change, **Copy for today**, History and backups. It is left out of print, copies, downloads, exports and AI requests.

## Keep images with a patient

Use de-identified images only. Check each one for names, dates and MRNs, since Folio cannot detect them in an image. Images are stored in this browser without encryption.

- Choose **Images** at the top of a rounds note. The panel shows the images of the patient whose note holds the cursor, or the patient on screen while rounding. Its heading names the patient.
- **Add images** takes one or more files. On an iPad or phone it also offers the camera and your photos. You can paste a screenshot: it goes to the patient named in the open panel, or to the patient whose note holds the cursor. You can also drag an image onto the note or the panel. If you copied cells from a spreadsheet, the text is pasted as before.
- Folio saves a copy with the longer side at most 2000 pixels and does not keep the original. Fine detail can be lost, so use your imaging system for diagnosis. Files over 30 MB are refused. Whether a HEIC photo opens depends on the browser.
- Choose an image to see it full screen. Use the arrow keys or the buttons for the next one, and choose the image again for its actual size. **Move to another patient** corrects a mistake.
- Images carry forward. Every day's note shows the same set for a patient, also after a bed change. **Delete** therefore removes an image from every day, and Undo cannot bring it back. An earlier version in History shows the patient's images and cannot change them.
- If you retype a heading for someone else, its images stay. Each then says **Added under** and the earlier heading, so move or delete them. If you remove a patient, their images wait under **Not linked to a patient** at the bottom of the panel.
- Images are never in print, copies, downloads, the handoff sheet, exports or AI requests. Backups include them. See [Back up your notes](#back-up-your-notes).

## Round through the day

- **Copy rounds for today** (Document options) starts today's note from yesterday's. Sections with text are muted and labeled **Carried from** with the date of the older note. Editing a section clears its label, and so does choosing the label to mark it reviewed. **To review** lists what is left. Text that is still waiting keeps its original date when copied again.
- When a rounds note on screen was last changed on an earlier day, a bar above the note offers **Copy for today**. It does the same as **Copy rounds for today**, and nothing is copied until you choose it. **Not now** puts the bar off for that note for the rest of the day. A note you change today is not offered, and the bar leaves while a historical version or a comparison is on screen.
- While rounding, amber lines above the note lead to the patient's sections carried for three or more days and to text that is also in another patient's note.
- **Start rounding** shows one patient at a time with their open items, **Previous** and **Next**, and **Mark seen**. Other patients cannot be edited by accident while they are off screen. Printing and downloads still include everyone. Seen marks apply to the current day. **Seen, next** marks the patient on screen as seen and brings the next unseen one in one tap. It is there while the patient on screen is unseen and someone unseen remains. **Mark seen** stays on the same patient. One Undo takes the mark back and returns to that patient. **Next unseen** skips anyone already marked seen and wraps to the beginning. It becomes the main button once you mark a patient seen. Sections with nothing written share one **Nothing written** line above Dispo. Choose a name to open that section and write in it, or **Show all**. A patient without any notes shows every section. The formatting bar, with Undo, appears when you click or tap in the note or change it, and leaves with the next patient. Printing and downloads keep every section. End rounding to review remaining work or resume at the last patient in this tab. Resume is available while Folio can still identify the same heading on the same day. Reloading the page clears this shortcut.
- **Patient list → Update from a new list** matches a refreshed census to the notes you have. Folio suggests matches only when a unique bed and the full heading label agree. A shared name prefix, a transfer or a repeated bed requires review. Identical labels have entry numbers in list order. Patients missing from the list stay unless you tick **Remove**. Nothing changes until **Update list**, and one Undo reverses it. Kept notes keep their text and heading. Only the bed changes.
- **Show what changed** (Document options or History) shows the note on screen with added text underlined and removed text struck through. Rounds start against the last version before that day, or the previous rounds document. Choose any other under **Compared with**. **Changes only** hides unchanged sections, and the arrows step through changes. It covers wording and checkboxes, not formatting or comments. Patients are matched by room and heading together. Anything less certain stays separate until you choose **Compare anyway**. The view is read-only, and printing or downloading always gives the plain note.
- **Handoff sheet** (Document options) opens a table of beds, primary issues, dispo, open items and review warnings. Switch to **Cards** for individual reports. Choose the fields, their order and the types of open items to include. Copy with formatting, copy plain text or print. Choose a patient heading in the preview to return to that note.
- **Condensed PDF** (Document options) fits multiple patients on each page. Start with every section or choose what to include for the whole list and for individual patients. Adjust the layout in the live preview, then use **Print / Save as PDF**.
- **Export formatted text** (Document options) copies the rounds, or downloads them as Word, rich text (RTF) or a web page. Section titles are in bold, underlined capitals. Your lines and bullets are joined into paragraphs, in your own words, except in Neuro, which stays as you wrote it. For a short list, choose **Summary and interval history** to export only each patient's room and name, summary and interval history. Choose which patients to include and check the preview before use, since joining adds periods and semicolons. Comments and edit times are left out. If any words would be lost, Folio copies and downloads nothing.
- Before you copy, print or download from the **Handoff sheet**, **Condensed PDF** and **Export formatted text** windows, Folio checks the text on screen for direct identifiers: an email address, phone number, Social Security number, record number, birth date or web link. It names what it found, in the same words for each kind, and never shows the matching text. The check runs on your device and is a hint only. It cannot tell that a note is de-identified.
- **Dictate** (microphone in the rounding bar, or Document options) records an addition for one patient and turns it into text with OpenAI. See below.
- **AI skills** (Document options) shortens a patient's note, updates its Interval History or runs instructions you saved, with Claude or OpenAI. See below.

## Customize rounds exports

Both dialogs open with everyone selected, including from one-patient view. In History they use the version on screen. Exporting leaves the notes and history unchanged. Use **Patients** to search by bed or heading, select by unit or review status, or change the order with the arrows or drag handles. Search only narrows the checklist. The preview and patient count reflect your actual selection. Check **Review exclusions** before sharing.

**Condensed PDF.** Start with Daily rounds for two columns at 8 pt on Letter. Try Notability for lighter headings, Maximum density to fit more patients or Ink saver for monochrome. **Compare layouts** counts pages for the same selection across five layouts. Choose landscape in **Page layout** to enable four columns. Set patient flow, paper, margins, spacing, typography, colors, headers and footers. Zoom only affects the preview.

Under **Contents**, choose **Selected sections** for the whole list or **Individual patients** to override global choices. The global checkboxes apply to all patients. In the patient selector, **Inherit** follows a global checkbox. **Include** and **Exclude** keep their own value when that checkbox changes. Recognized handwritten headings start their corresponding sections. Other top-level headings are grouped under **Other headings**. A partial export marks its pages and customized patient headings. The full note is the starting choice every time.

**Handoff sheet.** In **Handoff fields**, add summary, interval history, system sections, review flags or seen status. Change column widths using the relative weights and reorder optional fields with the arrows. Bed and primary issue always come first. Choose counts or section names for carried-forward warnings. Under **Open items**, filter unchecked tasks, `***` placeholders and review flags. A line matching several reasons appears once in that list. A selected section can also contain the original line. **Copy** supplies rich and plain text. **Copy plain text** supplies only text. Both omit repeated page headings. Check the result against the source notes before use.

**Presets.** Use **Manage** to save, update, duplicate, rename or delete a personal preset. Give it a nonclinical name. Presets can include section and field choices. Apply one explicitly to reuse them. Folio remembers layout and appearance separately for each export in this browser. Patient selections, manual patient order, individual overrides and temporary titles end when the dialog closes. Presets stay out of workspace backups. **Reset** restores the original choices and keeps saved presets.

**Printing.** Comments and private editing attributes stay out of these outputs. Visible content can still identify patients. A failed layout check clears the export and offers **Print full notes**, which includes every patient and section. With no valid export, the browser’s own print command also prints the full notes. Confirm the paper size and orientation in the system print dialog. Browser margins can vary, especially in Safari on iPad. Check the system preview before saving or printing.

## Review a draft offline

In a rounds document, put the cursor in a patient’s note and choose **Document options → Review locally**. Select a section, edit the draft and compare it with the original. This works offline without an API key. To review several patients, open **AI skills**, choose the patients and select **Review locally**. This opens their full notes, regardless of which sections you selected for sending.

Use **Keep original** to set an edit aside, **Use draft** to bring it back or **Reset edit** to undo your changes to a draft. The final preview and **Copy** reflect your choices. **Apply edits** updates that patient in one undo step. Closing the review or going back discards unapplied drafts.

## AI skills

1. Create an API key in the [Claude Console](https://platform.claude.com/) or on the [OpenAI platform](https://platform.openai.com/api-keys). Requests are billed to that account by use. A Claude or ChatGPT subscription is separate.
2. Choose **Document options → AI skills** and pick one under **Skill**. **Condense note** shortens the selected sections and can update Interval History. **Update Interval History** uses the selected sections as context and changes only Interval History. Your own skills follow (see below). Pick the service, paste the key and choose patients. Folio starts with the patient at the cursor.
3. Open **Sections to send** to leave out any section and its recent changes for every selected patient. Check **Exact text to be sent** for details repeated elsewhere. Folio leaves out patient headings and private comments. Local checks flag some possible email addresses, phone numbers, SSNs, medical record or account numbers, birth dates and web links. They can miss identifiers, including names. **Send de-identified text only.** Folio shows the planned request count and estimated input tokens before sending, and enforces your **Max requests per run** limit. Choose **Send** to start the requests. Pressing Enter in the key field does nothing.
4. While a batch runs, you can choose **Stop remaining** to cancel unfinished requests without losing completed cards. If an API key or rate-limit error occurs during a batch, Folio pauses unstarted notes so you can fix the issue and choose **Resume paused** or **Try again**. Open **Run log** to inspect or copy redacted request status, timing, token usage and check counts (no note text, patient labels, comments or keys are ever logged).
5. Use **Jump to review** to switch between patients. Choose any section to edit the suggestion, keep the original or omit a proposed new section. **Keep all originals** lets you start with the original and opt into individual changes. **Reset edit** restores the initial suggestion. If automated checks flag discrepancies or an omitted section, you can preview the exact section-only prompt and run one optional **Refine flagged sections** pass (capped at 1 pass per note).
6. Read the final text before copying or replacing. Folio checks numbers, dose units, checkboxes and `***` within sections and across the note. It flags changes in the counts of some English words indicating negation, uncertainty or treatment status. Check values marked as appearing only in removed text to make sure they read as past. **These checks can miss changes in meaning, values and events.**
7. Choose **Copy**, **Replace note** or **Replace Interval History**. The full-note preview and copy include the originals of excluded sections. Interval History alone copies just that section. Undo reverses one patient’s replacement, and the original stays in History.

### Your own skills

A skill is a set of instructions you write once and run on any patient's note. Choose **Templates & snippets → Skills → New skill**, write what you want and pick a result:

| Result | Good for | Then |
| --- | --- | --- |
| Writes new text | A handoff blurb, family update or to-do list | Edit it, copy it, or insert it into a section you choose |
| Updates sections | Rewriting a note in your style | Compare each section with the original, then replace |

- **Import a skill file** reads a `SKILL.md` or text file, such as one you use in Claude. Folio uses only the written instructions. It does not run scripts or open linked files, and tells you if the file mentions them. Read an imported skill before you save it.
- Run a skill from the Skills tab, from **AI skills**, or by name in **Commands**. Everything above still applies: nothing goes before **Send**, each patient is a separate request, and **Rules sent with each note** shows Folio's rules followed by your instructions.
- For new text, Folio points out numbers and doses that are not in the text it sent. It does not check the wording, or what was left out. Insert adds the text below what the section holds, replaces nothing and takes one Undo to reverse. A **Carried from** label stays until you review the section.
- With several patients, **Copy all** joins the results in list order, each under its bed and heading. Folio adds those headings on your device, so the copied text identifies patients even though the request did not.
- Keep patient information out of the instructions. Skills are stored in this browser without encryption and included in backups. Restoring adds missing skills and never replaces one. An older copy of Folio ignores them.

### Good to know

**Formatting and repeated headings.** Local and AI review use plain text drafts. Rewriting a section can remove colors, tables, comments and room links in that section. Kept sections retain their formatting in the editor. Repeated headings appear together in the preview and stay in their original positions in the editor. Edit those sections directly in the note. Copied text makes section names and `# Problem` lines bold and underlines the names of the body systems, Interval History, L/D/A and Dispo.

**Recent changes.** So that the AI can pick out new events, Folio compares each note with how it was about 24 hours ago and adds the lines that were removed or added. The dialog shows which version it used. After **Copy rounds for today** that is the earlier document. If nothing is that old, it is the oldest version. A patient without a clear match gets no changes. Removed lines can include a name you took out, so check them before sending. Clear **Send recent changes** to condense the current note alone.

**Send de-identified text only.** The service receives the text and handles it under your API account's terms. Both services can keep requests, usually for about 30 days and longer if a safety system flags them. Folio also asks OpenAI not to save the response for later use. If Claude's safety check declines a note, Claude tries once more with another Claude model. Folio stops waiting after 90 seconds per AI editing request and offers **Try again**. A timeout may still incur a charge. A duplicate section, incomplete response or malformed reply cannot replace your text.

The key is forgotten when the page closes or reloads, unless you tick **Remember on this device**. A remembered key is stored in this browser without encryption. Clear the tick to remove the saved key for that service. **Clear API keys** removes both services’ keys from this tab and browser storage. Close any other Folio tabs that might still hold a key. Do not remember a key on a shared computer.

## Dictation

1. Start rounding and tap the microphone, or put the cursor in a patient's note and choose **Document options → Dictate**. A red bar names the patient while it records, for up to 10 minutes.
2. Choose **Stop & transcribe** to send the recording to OpenAI, or **Save for later** to send nothing yet. Moving to the next patient while rounding stops and saves. **Recordings** beside the patient list shows what is waiting.
3. Read the text next to the recording. Numbers and doses are listed under **Listen again for**, and choosing one selects it in the text. Check drug names yourself.
4. Choose a section and **Insert**. The text goes below what is there, and one Undo takes it out. **Sort into sections** sends the dictated text to OpenAI and proposes where each part goes. Nothing is inserted until you choose **Insert**.

- **Dictate your own words, without names or other identifiers.** Do not record patients, families or colleagues. Audio is billed to and handled under your OpenAI account's terms. The key is the same one AI skills uses.
- A recording stays with its patient when beds change or repeat. If that patient is no longer in the list, Folio asks where the text goes.
- Recordings and their text are stored in this browser without encryption. They are deleted once the text is in a saved note, and are never in backups, downloads or printouts. If the page closes while recording, the last few seconds may be lost.
- Allow the microphone when the browser asks. Safari may refuse when Folio is opened as a file, so open it from a web address there. Only one Folio tab can record at a time.

## Edit and review

- **Timed edits** applies a color, bold and italic setting from now or a selected local time. Hover or tap tracked text to see its insertion time. Stopping the style leaves timestamps intact.
- Select text and choose **Assign** (bed icon). **Link in place** keeps the passage where it is and adds a shortcut under the chosen patient. **Move to note** moves eligible body text to a section. Choose **+ New room** to create a destination. Click a room badge to change or remove the link.
- Select a passage and choose **Comment** (speech bubble with a plus). Use **Comments** to jump to the passage, edit, resolve or reopen a comment.
- **Find in note** (magnifying glass in the header or **Cmd/Ctrl + F**) finds literal text, including punctuation, within a paragraph or table cell. **Enter** and **Shift + Enter** cycle through matches. **Aa** toggles case sensitivity. **Select** selects the active match for editing. **Escape** closes search. During rounding, only the visible patient is searched. Historical versions are searchable and remain read-only.
- **History** previews or restores earlier versions. Use **Cmd/Ctrl + S** to mark a version and **Cmd/Ctrl + K** to search document titles and text.
- Under **Document options**, choose **Print / Save as PDF** or **Download HTML** to share a static snapshot. These outputs include visible room labels and omit comment text. The HTML snapshot preserves checked tasks as read-only checkboxes. Both exports still contain the note itself.
- To use a menu by keyboard, focus its button and press **Enter**. Use **↑** and **↓** to move, **Home** or **End** to jump and **Escape** to return to the button.
- If a browser blocks automatic copy, check the selected preview and use **Cmd/Ctrl + C**. Manual copy uses the current selection and may preserve different formatting. Recheck the destination before pasting.

## Insert reusable text

1. Place the cursor inside a paragraph. Open **Document options → Insert snippet** and check the destination at the top. The insertion requires an empty selection and respects the current patient during rounding.
2. Choose a saved snippet or type plain text. Adjust the wording before inserting it. **Insert text** changes only the current note. **Undo** reverses that insertion in one step.
3. To keep new wording for later use, enter a name and choose **Insert and save snippet**. Only save generic text. Undo removes the insertion and leaves the reusable copy in Personal.

The picker includes plain snippets from **Templates & snippets**. For snippets with fill-in fields, use the library directly. Each snippet saved through **Insert and save snippet** is a Personal document named **Snippet ·** followed by its name. Edit that document to update the snippet. Keep the prefix and use paragraphs and line breaks. The picker skips rounds, headings, lists, tables, empty notes and Trash. Formatting, comments and room links stay out of inserted text. Workspace backups include saved snippets.

**Dictation in the snippet dialog** uses your device’s keyboard or accessibility tools. The separate **Dictate** feature for rounds can record audio with your permission and sends it only when you request transcription. Your device may use an external service. Check its privacy settings before dictating, use fictional text and review the transcript before inserting. Unsaved text in the dialog is discarded when you close it.

## Back up your notes

Open **Backup** in the sidebar. Both formats contain every document, comment and version, including Trash, pins, templates, snippets, skills and patient images. Recordings stay out of backups. Older backups without library entries still work. Both work offline. Browser storage, static HTML and other exports remain unencrypted.

- **Create encrypted backup** saves a password-protected `.folio` file. Use a unique passphrase of at least 12 characters and confirm it. Keep the password separate from the file. Folio does not store it and cannot reset it. Use a current version of Folio with Web Crypto support to open this format.
- **Download backup** saves a plain `.json` file compatible with earlier versions. Anyone with the file can read it.

**Include images** is ticked when you have images and shows their number and size. They make the file much larger. Clear it for a backup of the notes alone. If the file would be too large, Folio says so and downloads nothing.

Check that the file appears in Downloads. The browser can cancel a download after Folio starts it. Before deleting anything, test a restore in a separate browser profile and check the notes and History.

Choose **Restore from backup** and select either format. Enter the password if prompted. Folio adds missing documents, skips versions already present and keeps a separate copy of a document that has changed independently. If some entries in the file are damaged or come from a later version, Folio restores the rest and tells you how many it could not read. If a password is incorrect or no document in the file can be read, nothing is imported. If the restore cannot be saved, keep a copy of your current notes, check available space, close other Folio tabs and try again. Never clear browser data to troubleshoot a missing note.

Each device and browser keeps its own notes, and the browser can clear them. Safari may do this for a website that has not been opened for a while. After 3 days with changes that are not in a backup, Folio offers **Download backup** or **Tomorrow**. The reminder opens the same format choices. The sidebar shows when you last made one. The **Backup** window also shows how much storage is in use and how much the browser offers, whether the browser may clear it to save space, when you last made a backup and how many documents and images changed since. It also says when that backup was made without images. These figures come from the browser and are rough. The bottom of the window shows your Folio version, which helps when you report a problem. [CHANGELOG.md](CHANGELOG.md) lists what changed.

**If the status shows Not saved,** keep the page open and download a backup. Choose a format and check that the download completed before leaving. Folio retries every few seconds. If the page closes first, reopen the same file in the same browser profile. Folio looks for recovery drafts. A full or blocked browser store can prevent even a draft from being saved.

**In two tabs,** each tab shows what the other saved. If both changed the same document, choose **Keep both**. Your version becomes a separate document marked “(this tab)”. If the save fails, keep the tab open, download a backup, free space and retry. If several tabs closed with different drafts, check documents marked “(recovered)” as well as the original.

**After updating Folio,** your notes are copied to larger browser storage and checked. The earlier copy stays until you remove it under **Backup**. Stop using older copies of Folio, since they still open the earlier notes. Anything you change there is added as a separate document.

**The project export contains the software and fictional samples.** Browser-saved notes and version history stay in the original workspace. Downloaded HTML snapshots cannot restore a workspace. Use a backup file for that.

## Build and check a release

Use Node.js with npm and Python 3.10 or later. From the source directory on macOS or Linux, run the following commands.

```sh
npm ci
python3 -m venv .venv
source .venv/bin/activate
python3 -m pip install -r requirements-dev.txt
python3 -m playwright install chromium webkit
npm test
npm run export
python3 verify_export.py
```

After setup, `npm run release:check` runs the last three commands in order. `npm test` first runs the unit tests for the modules that need no page (`npm run test:unit`, Node's own test runner), then rebuilds and runs the browser scenarios in Chromium and WebKit. To run one browser or a few scenarios, name them, as in `python3 test_editor.py webkit saving carried`. The suite goes on after a failure and lists every failed scenario at the end. The GitHub Actions workflow runs the two browsers in parallel on pull requests, pushes to main and manual runs, then checks the handoff files. It also checks for a stale generated file. It has read-only repository permissions and does not deploy.

The hosted copy is deployed from `vercel.json`, which copies `index.html` with `manifest.webmanifest` and the three icons. `make_icons.py` redraws those icons from the brand mark in `page.html`.

The build writes `index.html`. The export writes `exports/Folio.html` and `exports/Folio-source.zip`. The final check opens the standalone file offline in clean Chromium and touch WebKit profiles, checks a saved edit, transfers an encrypted backup between browsers, exercises a 100-patient list at widths from 320 to 1440 pixels and compares the packaged source with the working files. Review [PROGRESS.md](PROGRESS.md) for the release checklist and [AGENTS.md](AGENTS.md) for development guidance.

## Continue development with another tool

Give the tool `Folio-source.zip` and ask it to extract the folder and read [AGENTS.md](AGENTS.md). If ZIP upload is unavailable, provide the unpacked project folder. The generated HTML alone is sufficient for running the editor. The source files make edits and testing much easier.

Suggested first prompt

> Read AGENTS.md and README.md in the Folio folder. Implement [describe the change] in the source files. Preserve offline operation, existing saved documents, room boundaries, comments and insertion times. Use fictional fixtures. Run the relevant regression tests, rebuild the app and return the updated standalone HTML and source ZIP. Tell me what you verified and what remains untested.
