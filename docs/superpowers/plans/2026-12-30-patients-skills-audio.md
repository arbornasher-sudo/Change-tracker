# Smarter patient entry, custom skills and audio notes

Date: 2026-12-30. Status: **parts 1, 2 and 4A (dictation) built**. Parts 3 and 4B (bedside) are proposed.

**Goal:** Add patients from whatever text is at hand and get a properly formatted note, run your own AI instructions as well as Condense, and record a note for each patient on rounds, by dictation or at the bedside.

**Order:** four parts, each its own pull request and useful alone.

| Part | What you get | Needs internet |
| --- | --- | --- |
| 1. Smarter patient entry | One box that reads messy lists, asks when unsure and formats the note | No |
| 2. Custom skills | Your own saved instructions beside Condense | Yes, on Send |
| 3. AI sorting for messy text | A fallback for text that part 1 cannot read | Yes, on Send |
| 4. Audio notes | Record for a patient, transcribe, review, insert | Only to transcribe |

Part 1 comes first because it fixes a patient-boundary error (below). Parts 3 and 4 reuse part 2.

## What was found

Fictional text was pasted into the current build in Chromium on 2026-12-30.

| Pasted | Before part 1 |
| --- | --- |
| `ICU 14 Sample` after another patient | **Joins the previous patient's note, along with everything under it. No warning.** |
| `67 year old man in H22-3 with…` | Creates "Bed 67" |
| `Example (H22-3) 67M SAH`, `Example 1234` | Whole list rejected |
| `**Neuro:** ok` (Markdown bold) | Whole list rejected |
| `FEN/GI:`, `Pulmonary/Vent:`, `Infectious:`, `Overnight:`, `Neuro exam:`, `CV- ok` | Left as plain text in the section above |
| `1234 Example. Neuro: … CV: … Resp: …` on one line | All of it becomes the patient's heading |
| `Neuro:`, `Pulm:`, `Cardiac:`, `### Neuro`, `12 Example 67M` | Read correctly |

For audio, also checked:

- Recording works from a local file in Chromium, and clips can be stored in IndexedDB. Playback is blocked by the content security policy until `media-src blob:` is added. With it, playback works.
- OpenAI's transcription endpoint accepts browser requests from a website and from a local file (preflight only, no real transcription was run). Its host is already allowed.
- The Claude API does not take audio, so transcription needs an OpenAI key even if Claude does everything else.
- OpenAI recommends `gpt-transcribe`. Its older transcription models shut down on 2027-02-26. Files can be up to 25 MB. OpenAI's data controls page lists no retention and no training use for this endpoint, unlike the roughly 30 days for note requests.

## Decided: who is recorded

Both **your own dictation** and **bedside conversations** (answered 2026-12-30). Dictation can stay de-identified. A bedside conversation cannot: voices identify people, and names will be said. [ADR-0002](../../decisions/ADR-0002-send-notes-to-ai-with-the-users-key.md) allows de-identified text only, so bedside recording needs three things that are outside the code:

1. **Permission from your hospital** to record at the bedside on this device, and its rule for consent. Some states require everyone's consent.
2. **A signed agreement with OpenAI (BAA).** An admin of an eligible API account can accept it under **Settings → Organization → General → HIPAA compliance support**. OpenAI also requires its Modified Retention setting. The transcription and note endpoints are on its [covered list](https://help.openai.com/en/articles/20001069-hipaa-eligible-products-and-functionality) (checked 2026-12-30).
3. **An approved place to keep the notes.** Folio stores notes and recordings in the browser without encryption, and its rule is de-identified notes only. A hospital-managed, encrypted device may be required.

So part 4 is split. **4A, dictation** can be built and used without these. **4B, bedside** is built on top of it and stays off until you confirm all three. Folio cannot check them for you.

## Rules for every part

- Vanilla JS modules, no new runtime dependency, one HTML file that works offline. Same build targets.
- Nothing is sent before the user presses a button that says so. `connect-src` does not change.
- Keys, note text, transcripts and audio stay out of logs. Keys and audio stay out of backups and exports.
- Every change to a note is one undo step. Existing text is never dropped silently.
- Tests use fictional text and intercepted requests. New files are added to `export.py`, `AGENTS.md` and `README.md`.

---

## Part 1. Smarter patient entry

**What you see.** **Add patient** opens one box in place of the paste field plus form. Type `H22-3 67M aSAH` or paste anything from one line to full notes. A list that reads cleanly is added at once, as today. If any line is uncertain, a preview opens first:

```text
Add patients                                         3 found · 1 to check
H22-3   Example  67M aSAH      Neuro, CV, Resp
H22-4   Sample   50F ICH       Neuro, GI (from "FEN/GI")
? "ICU 14 Demo"                ( New patient )  ( Keep in H22-4's note )
Not placed: "MSK/Skin: intact" [ Keep under GI v ]
                                                    [ Add 3 patients ]
```

Beds and issues can be edited there. A repeated bed is flagged, never merged. The same preview opens for an uncertain paste straight into the note.

**Reading rules**

- Accept room last or in parentheses, unit prefixes with a space (`ICU 14`), Markdown bold and bullets around labels, `Label-` without a space, and several labels on one line.
- More section names: FEN/GI, Pulmonary/Vent, Infectious, Overnight, Neuro exam and similar. Labels with no matching section (MSK/Skin, Plan, HPI) stay where they were typed and are listed as not placed.
- A line that might start a patient is a question, never a silent choice. An age such as `67 year old` is never a bed.
- When you correct a label, **Remember this** keeps the label and its section on this device. No patient text is kept.

**Formatting applied**

- Standard headings in your template's order for blank patients. Pasted notes keep their own order.
- `# Problem` lines bold, `[ ]` and `[x]` as checkboxes, `•` lines as bullets, `DISPO` as its own line.
- A typed dash stays a dash. In these notes `- fever` can mean "no fever", so turning it into a bullet would change the meaning.
- **Tidy formatting** (Document options) applies the same rules to a patient already in the note.

**What was built**

- [x] **1.1 Boundaries.** Scenario `smart_add` covers every row of the table above. Existing `rounds_paste` and `new_list` cases pass unchanged.
- [x] **1.2 Uncertainty.** `parseRounds()` returns `check` when a line may start a patient. `settleRounds()` applies the answers and `buildRounds()` makes the note.
- [x] **1.3 Preview.** `add-patients.js`: `checkPatients()`, used by the patient field, a paste into the note and **Update from a new list**. **Add from text** reads typed text.
- [x] **1.4 Formatting.** `tidy.js` and `tidyNote()`, used on paste and by **Tidy formatting**. A note that already has section headings keeps typed labels where they are, so no text changes section.
- **1.5 Remembered labels** was left out. The added names cover the labels that failed.

**Changed from the plan**

- The Bed and Primary issue form stays below the text box. It is still quicker for one blank note.
- The preview lists the sections found in each entry. Labels with no matching section stay in place but are not listed there.

## Part 2. Custom skills

**What you see.** **Templates & snippets** gains a **Skills** tab. A skill has a name, your instructions and one kind of result:

| Result | Used for | What you can do with it |
| --- | --- | --- |
| Updates sections | Rewriting into your progress note style | The current review screen: compare, edit, keep originals, replace |
| Writes new text | Handoff blurb, family update, to-do list | Edit, copy, or insert into a section you choose |

**Import** accepts a `SKILL.md` or text file, so instructions you already use in Claude can be brought over. Only the written instructions are used. Scripts and linked files do not run, and Folio says so if the file mentions them. Edit, duplicate and delete work as they do for snippets.

The **Condense with AI** dialog becomes **AI skills**. Its Task buttons become a list: Condense note, Update Interval History, then yours. Patient choice, section choice, exact text, request limit, stop and run log stay as they are.

**Design choices**

- One request per patient, as now, so patients cannot mix. For a whole-list result such as a handoff, **Copy all** joins the results in room order and adds bed labels on the device.
- Folio's own rules go before yours: the note is data, keep values as written, fixed reply format. The exact-text screen shows both. Review, value checks and limits are enforced in code, so a skill cannot switch them off.
- For new text, a summary leaves values out on purpose. The check marks only values that are not in the note, and says that is all it checked.
- Skills are stored under a new key, `folio.skills.1`, and a new `skills` field in backups. Putting them in the existing library would make older copies of Folio reject the library and the whole backup, since `readLibrary()` refuses unknown kinds.

**Built 2026-12-30.** Changes from the plan:

- Instructions can be 40,000 characters. A rounds skill already in use has about 22,000.
- **Refine flagged sections** is not offered for a saved skill, since it applies the rules of Condense. A section that a skill does not return keeps its original text and is not reported as missing.
- Inserting a result keeps a section's **Carried from** label, since adding AI text is not a review.
- Restoring a backup adds skills and never replaces one. A different skill with a name already in use arrives with a number after its name.
- The form and the list are in their own file, `skills-view.js`.

**Tasks**

- [x] **2.1 Storage.** New `skills.js`: `readSkills()`, `loadSkills()`, `saveSkills()`, `mergeSkills()`, `parseSkillFile(text) → {name, instructions, warnings}`. A skill is `{id, name, instructions, result:'sections'|'text', updated}`, instructions up to 40,000 characters. Extend `readBackup()` and restore. A damaged skill must not block restoring notes.
- [x] **2.2 Requests.** `ai-service.js`: `skillTask(skill) → {name, rules, keys, result}` and a second reply shape `{text, flags}`. Same handling of refused, cut-off and malformed replies.
- [x] **2.3 Editor.** Skills tab, form, import, and a Commands entry for each skill.
- [x] **2.4 Running and review.** `ai-view.js` takes tasks from the built-in and saved lists. A deleted skill falls back to Condense. New `ai-text-review.js` for text results, with insert through one undo step.
- [x] **2.5 Scenario `custom_skills`:** both result kinds, import with front matter, exact text equals what is sent, instructions inside a note are not followed as rules, backup round trip, an old backup, repeated beds, undo.

## Part 3. AI sorting for messy text

For text part 1 cannot read, such as dictated paragraphs or another service's sign-out, the preview offers **Sort with AI**.

Folio splits the text into numbered pieces. The AI returns only numbers: which piece belongs to which patient and section. Folio then builds the notes from your original words. The AI cannot change, invent or drop text, because it never writes any. Pieces it leaves out are listed as not placed.

- Unlike Condense, this sends the patient lines too, so names in the text would go. The exact text and the identifier hints are shown first.
- [ ] **3.1** Add ADR-0004 for sending pasted lists.
- [ ] **3.2** `splitPieces(text)` and `buildFromPlan(pieces, plan)` in `add-patients.js`. Reject unknown numbers, a piece used twice and unknown sections.
- [ ] **3.3** Scenario `sort_list`: every word is kept, a bad plan changes nothing, results open in the part 1 preview.

## Part 4. Audio notes

**What you see.** A microphone in the rounding bar, beside **Mark seen**, and in the patient's section menu. Choose **Dictate** or, once it is turned on, **Bedside**.

```text
< Bed H22-3 · 67M aSAH >        ● Dictating 0:42   [Stop & transcribe] [Save for later]
```

1. Record. The bar names the patient the whole time. Moving to the next patient stops and saves the recording.
2. **Stop & transcribe** sends that recording to OpenAI. **Save for later** sends nothing, for poor Wi-Fi or a run through all patients. A count shows what is waiting.
3. Check the transcript beside a play button. Numbers and doses are highlighted because they are the easiest to mishear.
4. **Insert** into a section you choose, or **Sort into sections**, a built-in skill that proposes additions per section. Additions go below what is there. Existing text is not rewritten.
5. The recording is deleted once its text is inserted. You can delete it earlier. An unfinished recording stays until you act on it.

**What differs at the bedside**

| | Dictate | Bedside |
| --- | --- | --- |
| Before recording | Nothing | **Everyone here agreed to be recorded**, ticked for each patient. Saved as a time only, no names. |
| On screen | Timer | Timer and a large **Recording** sign others can see. **Pause** for private moments. |
| Limit | 10 minutes, about 2 MB | 60 minutes, about 14 MB, under OpenAI's 25 MB limit |
| Result | Your words, ready to insert | A draft summary per section to review. The full transcript is for checking and is never inserted. |
| Uncertain points | Numbers highlighted | Also flags plans that were discussed but not clearly decided |
| Deleting | Recording, after insert | Recording and transcript, after insert |

- **No speaker labels at first.** OpenAI's only model that provides them shuts down on 2027-02-26, and its replacement does not. Folio says who spoke is unknown and never guesses. A family report must not read as an exam finding, so the summary marks reported information as reported.
- The summary is a second request to the service you use for notes. If that is Claude, Anthropic needs its own agreement too.

**Design choices**

- A recording belongs to a document and the heading's stable ID, not the bed, since beds repeat. The ID is set when recording starts, outside undo history. If that heading is gone, Folio asks where the recording goes.
- Audio is written every few seconds to a separate database, `folio-audio`. A reload or a locked iPad loses seconds, not the recording. Raising the version of the existing `folio` database would stop older copies from opening the notes.
- Speech settings: 32 kbps, WebM or MP4 depending on the browser, with ICU terms and drug names sent as spelling hints.
- Add only `media-src blob:` to the content security policy.

**Other ways considered**

- **The browser's built-in speech recognition** is free, but which company receives the audio depends on the browser, and it varies on iPad.
- **A speech model inside Folio** is the most private and works offline. It needs a large separate download, which ends the single small file, and it would be slow on an iPad.
- **The iPad keyboard's dictation key** already types into Folio today at no cost. It does not keep audio to check against or sort by section.

**Tasks**

**4A, dictation**

**Built 2026-12-30.** Changes from the plan:

- Away from rounding, **Dictate** is in Document options and Commands instead of the section menu, which only folds sections.
- A new `audio-view.js` holds the recording bar and the **Recordings** window.
- Text goes in place of a section's blank line when that is all the section holds. This now also applies to text inserted from a skill.
- If the note cannot be saved after inserting, the recording is kept and **Insert** goes away, so the text cannot go in twice.

- [x] **4.1** Add ADR-0005 for sending your own dictation.
- [x] **4.2** New `audio-store.js`: `begin`, `append`, `finish`, `list(docId)`, `remove`. Handle storage full, and clips whose document was deleted.
- [x] **4.3** New `audio-notes.js`: recorder states, microphone refused, no microphone, interruption, second tab already recording.
- [x] **4.4** `transcribe({key, blob, signal})` in `ai-service.js`, with the existing timeout and error handling. Asks for an OpenAI key if there is none.
- [x] **4.5** Transcript review, insert, and **Sort into sections** using part 2.
- [x] **4.6** Scenario `audio_notes`: right patient with repeated beds, sort and undo during recording, reload in the middle, offline then retry, deletion after insert, nothing in backup, print or download. Chromium uses its fake microphone. WebKit needs a stand-in recorder, so it does not prove Safari works.

**4B, bedside** (after 4A, and after the three items above are confirmed)

- [ ] **4.7** Add ADR-0006 for identifiable recordings. It replaces the de-identified rule for this feature only and records who approved it.
- [ ] **4.8** A setting, off by default, that lists the three requirements. Agreement tick for each patient, Recording sign, Pause and the 60 minute limit.
- [ ] **4.9** Summary skill for conversations: reported versus examined, undecided plans flagged, transcript deleted after insert.
- [ ] **4.10** Scenario `bedside_audio`: off by default, no recording without the tick, pause leaves no audio, transcript never reaches the note, backup, print or download.

---

## Checks before each part is merged

- Full suite in Chromium at 1440 px and WebKit at 820 px, screenshots inspected, export opened in a clean profile.
- Part 4 also needs you to try a real iPad: microphone prompt, screen lock while recording, playback, and a real transcription with drug names. For 4B, also a noisy room and a 60 minute recording.

## Not included

Live captions while speaking, speaker labels (see part 4), skills that see several patients in one request, skills that run code, and syncing skills or audio between devices.
