# Folio

Folio is an offline rich text editor for personal writing and Neuro ICU rounding notes on desktops and tablets. It runs as a single HTML file with fictional examples. It has no account, server, or sync service. One optional feature, **Condense with AI**, uses the internet and your own API key.

## Open the app

Open `Folio.html` in a current desktop browser. In the source ZIP, extract the `Folio` folder first and open `index.html`. Both run without a build or internet connection. On a tablet, use a browser that runs the HTML and JavaScript, since some file viewers only preview documents.

**Use fictional or de-identified text only.** Folio saves notes, comments and prior versions in browser storage without app-level encryption. Check for **Saved locally** before leaving. A new file path, browser, device or private window can have a separate workspace. Keep your existing file and browser profile if you need to return to existing notes.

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

Choose **Open items** above the note to see unchecked tasks, `***` placeholders and review flags for every patient in room order. Choose an item to go to it.

## Round through the day

- **Copy rounds for today** (Document options) starts today's note from yesterday's. Sections with text are muted and labeled **Carried from** with the date of the older note. Editing a section clears its label, and so does choosing the label to mark it reviewed. **To review** lists what is left. Text that is still waiting keeps its original date when copied again.
- **Start rounding** shows one patient at a time with their open items, **Previous** and **Next**, and **Mark seen**. Other patients cannot be edited by accident while they are off screen. Printing and downloads still include everyone. Seen marks apply to the current day.
- **Patient list → Update from a new list** matches a refreshed census to the notes you have. Folio suggests matches only when a unique bed and the full heading label agree. A shared name prefix, a transfer or a repeated bed requires review. Identical labels have entry numbers in list order. Patients missing from the list stay unless you tick **Remove**. Nothing changes until **Update list**, and one Undo reverses it. Kept notes keep their text and heading. Only the bed changes.
- **Show what changed** (Document options or History) shows the note on screen with added text underlined and removed text struck through. Rounds start against the last version before that day, or the previous rounds document. Choose any other under **Compared with**. **Changes only** hides unchanged sections, and the arrows step through changes. It covers wording and checkboxes, not formatting or comments. Patients are matched by room and heading together. Anything less certain stays separate until you choose **Compare anyway**. The view is read-only, and printing or downloading always gives the plain note.
- **Handoff sheet** (Document options) gathers bed, primary issue, dispo and open items to copy or print. It notes sections not yet reviewed and leaves comments out.
- **Condensed PDF** (Document options) fits many patients on a page, with a preview and page count. Choose text size, columns, spacing, color, paper, whether to keep each patient in one column, and which patients to include. Folio remembers the layout in this browser. The patient choice returns to everyone each time. Sections with nothing written are gathered into one line. A patient who continues in another column is named again there. Comments are left out. If any text does not fit, Folio offers the full notes instead of printing an incomplete page.
- **Export formatted text** (Document options) copies the rounds, or downloads them as Word, rich text (RTF) or a web page. Section titles are in bold, underlined capitals. Your lines and bullets are joined into paragraphs, in your own words, except in Neuro, which stays as you wrote it. For a short list, choose **Summary and interval history** to export only each patient's room and name, summary and interval history. Choose which patients to include and check the preview before use, since joining adds periods and semicolons. Comments and edit times are left out. If any words would be lost, Folio copies and downloads nothing.
- **Condense with AI** (Document options) shortens a patient's note, or updates its Interval History, with Claude or OpenAI. See below.

## Condense with AI

1. Create an API key in the [Claude Console](https://platform.claude.com/) or on the [OpenAI platform](https://platform.openai.com/api-keys). Requests are billed to that account by use. A Claude or ChatGPT subscription is separate.
2. Open a rounds document and choose **Document options → Condense with AI**. Pick a task: **Condense note** shortens every section and updates Interval History, and **Update Interval History** changes that section only. Then pick the service, paste the key and choose patients. The patient at the cursor is chosen for you.
3. Read **Exact text to be sent**, then choose **Send**. Nothing leaves Folio before that. Bed numbers, patient headings and comments are not sent. Names inside the text are, so check it.
4. Compare the two versions side by side. Numbers, dose units and `***` that differ are marked. A value found only in removed text has its own mark, so you can check that it reads as past. **Wording and missed events are not checked, so read each note before you use it.**
5. Choose **Copy** or **Replace note**. One Undo reverses a replacement, and the original stays in History. Colors, tables, comments and room links in the replaced text are removed. Section names and `# Problem` lines are bold in the result and in copied text. Copied text also underlines the names of the body systems, Interval History, L/D/A and Dispo.

**Recent changes.** So that the AI can pick out new events, Folio compares each note with how it was about 24 hours ago and adds the lines that were removed or added. The dialog shows which version it used. After **Copy rounds for today** that is the earlier document. If nothing is that old, it is the oldest version. A patient without a clear match gets no changes. Removed lines can include a name you took out, so check them before sending. Clear **Send recent changes** to condense the current note alone.

**Send de-identified text only.** The service receives the text and handles it under your API account's terms. Both services can keep requests, usually for about 30 days and longer if a safety system flags them. Folio also asks OpenAI not to save the response for later use. If Claude's safety check declines a note, Claude tries once more with another Claude model. Folio stops waiting after two minutes per request and offers **Try again**. A timeout may still incur a charge. A duplicate section, incomplete response or malformed reply cannot replace your text.

The key is forgotten when the page closes or reloads, unless you tick **Remember on this device**. A remembered key is stored in this browser without encryption. Clear the tick to remove it. Do not remember a key on a shared computer.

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

Each saved snippet is a Personal document named **Snippet ·** followed by its name. Edit that document to update the snippet. Keep the prefix and use paragraphs and line breaks. The picker skips rounds, headings, lists, tables, empty notes and Trash. Formatting, comments and room links stay out of inserted text. Workspace backups include saved snippets.

**Dictation** uses your device’s keyboard or accessibility tools. Folio does not request microphone access or send audio. Your device may use an external service. Check its privacy settings before dictating, use fictional text and review the transcript before inserting. Unsaved text in the dialog is discarded when you close it.

## Back up your notes

Open **Backup** in the sidebar. Both formats contain every document, comment and version, including Trash. Both work offline. Browser storage, static HTML and other exports remain unencrypted.

- **Create encrypted backup** saves a password-protected `.folio` file. Use a unique passphrase of at least 12 characters and confirm it. Keep the password separate from the file. Folio does not store it and cannot reset it. Use a current version of Folio with Web Crypto support to open this format.
- **Download backup** saves a plain `.json` file compatible with earlier versions. Anyone with the file can read it.

Check that the file appears in Downloads. The browser can cancel a download after Folio starts it. Before deleting anything, test a restore in a separate browser profile and check the notes and History.

Choose **Restore from backup** and select either format. Enter the password if prompted. Folio adds missing documents, skips versions already present and keeps a separate copy of a document that has changed independently. If a password is incorrect or the file fails validation, nothing is imported. If the restore cannot be saved, keep a copy of your current notes, check available space, close other Folio tabs and try again. Never clear browser data to troubleshoot a missing note.

Each device and browser keeps its own notes, and the browser can clear them. Safari may do this for a website that has not been opened for a while. After 3 days with changes that are not in a backup, Folio offers **Download backup** or **Tomorrow**. The reminder opens the same format choices. The sidebar shows when you last made one.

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

After setup, `npm run release:check` runs the last three commands in order. The GitHub Actions workflow runs these checks on pull requests, pushes to main and manual runs. It also checks for a stale generated file. It has read-only repository permissions and does not deploy.

The build writes `index.html`. The export writes `exports/Folio.html` and `exports/Folio-source.zip`. The final check opens the standalone file offline in clean Chromium and touch WebKit profiles, checks a saved edit, transfers an encrypted backup between browsers, exercises a 100-patient list at widths from 320 to 1440 pixels and compares the packaged source with the working files. Review [PROGRESS.md](PROGRESS.md) for the release checklist and [AGENTS.md](AGENTS.md) for development guidance.

## Continue development with another tool

Give the tool `Folio-source.zip` and ask it to extract the folder and read [AGENTS.md](AGENTS.md). If ZIP upload is unavailable, provide the unpacked project folder. The generated HTML alone is sufficient for running the editor. The source files make edits and testing much easier.

Suggested first prompt

> Read AGENTS.md and README.md in the Folio folder. Implement [describe the change] in the source files. Preserve offline operation, existing saved documents, room boundaries, comments and insertion times. Use fictional fixtures. Run the relevant regression tests, rebuild the app and return the updated standalone HTML and source ZIP. Tell me what you verified and what remains untested.
