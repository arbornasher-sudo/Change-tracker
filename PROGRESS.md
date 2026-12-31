# Folio release review

## 2026-12-31 · Offline release candidate

The browser release checks passed for fictional and de-identified notes. No critical or high-severity defect remains open from this run. Physical device, assistive technology and live service checks are still outstanding. This is a local writing tool. Identifiable clinical records remain outside its intended use.

## Integration with upstream main

Merged the local release work with the 15 commits through `e79b400`. Main added the template library, patient navigation, task dashboard, recording and transcription, section review, custom skills and expanded export choices. The merged suite contains 31 scenarios per engine.

- Kept main’s 90-second AI editing timeout, reply validation and request limits. Dictation records locally with permission. Transcription requires an explicit action and sends audio to OpenAI. No live requests were used for verification.
- Encrypted and JSON backups include the template library and skills. Recordings and transcripts awaiting insertion stay outside both formats. Document imports commit atomically in IndexedDB. Library and skill imports use separate browser storage and report failures separately.
- Find expands the section containing the active match. The quick insertion preview offers plain library snippets alongside Personal snippets. Fill-in snippets continue to use the library prompts.
- Preserved the Commands and Appearance shortcuts in Document options and verified keyboard navigation with both sidebar layouts. Adjusted the combined toolbar for 320-pixel screens.
- Dictation requests pending audio before unload and detaches its background handler on page hide. Clips with a failed final write are marked interrupted. Closing a recording stops playback and releases its local URL. The WebKit microphone fixture uses a stable simulated device.
- Verified JSON transfers in both directions against `e79b400` in both browsers, including all four sample documents and their saved versions. Checked three successive interrupted reloads in WebKit and three playback cleanup cycles in each browser.

## Follow-up verification and fixes

The first browser run passed 17 scenarios in each engine. Additional checks uncovered failures that the original cases did not exercise. These are now covered by regression tests.

- **P0 · Roster transfers.** Reproduced corrupted headings after several bed codes changed length in one update. Each edit now maps the original position through prior changes and checks the resulting heading before committing. A shared label prefix cannot authorize a match. Identical entries are numbered for matching and removal.
- **P0 · Recovery.** Two closed tabs on one revision could displace each other’s drafts. At most one continues the original. Independent edits and their pending versions are recovered separately. **Keep both** reads the original and stores the copy in one transaction. A simulated write failure leaves the conflict and draft available for retry. Malformed version content and mismatched storage keys are rejected.
- **P0 · Sharing.** Reopened a static HTML download and found a completed task displayed as unchecked. The snapshot now carries the actual state as a disabled checkbox. When automatic copy was blocked, a later manual copy could include a deselected patient. The clipboard handler now exists only during the requested copy. Reproduced the fault and verified the fix on both engines.
- **P1 · Reusable text.** Added **Insert snippet** with a visible destination, editable preview, one-step undo and optional reuse. Saved snippets are Personal documents. The insertion accepts a cursor inside a paragraph, skips non-text templates and emits only text and line breaks. A device keyboard can supply dictated text in the snippet dialog. Patient dictation is a separate action.
- **P2 · Keyboard.** Menus opened with Enter focus their first action, support arrows and Home/End, and return focus on Escape. Read-only comparison hides editing actions and prevents saving a checkpoint or replacing the note through AI.

## Earlier work in this release

- **P0 · Data integrity.** Backup imports now add missing records in one transaction. A collision with an unseen record aborts the whole import. A stale tab cannot clear a reminder for newer revisions in storage. Initial status now says “Opening notes…” until notes load.
- **P0 · Recovery and privacy.** Added optional encrypted `.folio` backups alongside existing JSON backups. Both use the original validation and merge rules. A reminder now opens the format choices. A wrong password or damaged encrypted file leaves the workspace alone.
- **P0 · Attribution and fidelity.** Bed-only headings such as “Bed X” require review. Preserved leading dashes and minus signs in disposition and section text. Hard breaks in open items remain separated. Fixed Select All on touch browsers reporting mismatched keyboard conventions, preventing accidental roster duplication.
- **P0 · Concurrent tabs.** WebKit file tabs could miss broadcast and storage events after a reload. They now also check a content-free change token while visible. Revision checks and Keep both remain the final protection.
- **P1 · Editing.** Added Cmd/Ctrl + F, literal search across inline formatting, case matching, previous and next, select, and read-only history search. Rounding limits results to the visible patient. Search decorations stay out of saved versions, downloads and print.
- **P1 · AI review.** Added a request deadline, now 90 seconds for AI editing after the merge, and rejected ambiguous duplicate response sections. A timeout requires a deliberate retry. Closing the dialog still cancels outstanding work.
- **P2–P3 · Quality.** Fixed WebKit resize feedback errors, added responsive search and backup controls, and updated usage and recovery guidance. Added a repeatable package verifier and a read-only GitHub Actions workflow. No runtime dependency or network endpoint was added.

## Verification checklist before merging main

- [x] Read the repository guidance, release history and design decisions. No open issues returned by the repository issue search. There was no prior progress file.
- [x] Baseline Chromium passed 15 scenarios. Reproduced WebKit failures in roster paste, cross-tab updates and resize handling. Added regressions and retained the original scenarios.
- [x] The pre-merge `npm run release:check` passed. Its `npm test` step ran all 18 scenarios in Chromium at 1440 pixels and all 18 in touch-enabled WebKit at 820 pixels (36 of 36 passed). Coverage includes rich paste, duplicate beds, transfer matching, hidden-patient edits, undo and redo, carried sections, history, comparison and task attribution.
- [x] Opened the original HTML from commit `25a4d0f` and the candidate in separate browser profiles. Used the download and restore controls in both directions in both engines. All four JSON transfers preserved four documents and matched each version’s title, timestamp, label and HTML after reload.
- [x] Exercised storage migration, drafts after closure, retry, limited storage, simultaneous edits, malformed backups, password failure, tampered files, insert collisions and recovery. Used synthetic data only.
- [x] Tested both AI integrations through intercepted replies, including malformed, refused, incomplete, canceled and timed-out requests. The timeout test triggered the deadline callback with a held request. No service received data.
- [x] Inspected desktop and tablet screenshots and rendered Chromium PDFs. Sample full print produced four pages, handoff one, condensed one, long condensed nine, and Letter and A4 fixtures two each. All 19 pages contained text. Every extracted word box lay within its page bounds. Checked preview fidelity, Word, RTF, HTML, copied text and omission of private annotations.
- [x] `npm run export` and `python3 verify_export.py` passed. Clean profiles opened the standalone HTML, edited, reloaded, searched, opened handoff, downloaded backups and transferred an encrypted backup from Chromium to WebKit. HTTP(S) was blocked in both. Chromium also used offline emulation. WebKit's offline emulator rejected file navigation, so its test blocked network requests individually.
- [x] Restored a synthetic 100-patient roster with 6,000 search matches, navigated to the last match and checked 60 matches in one-patient mode. Checked widths of 320, 390, 600, 768, 820, 1024 and 1440 pixels. Separately edited and reloaded a 100-patient note in both engines.
- [x] Extracted the source ZIP into a clean directory, installed locked dependencies from the local npm cache and rebuilt identical HTML and ZIP files.
- [x] Exercised snippet creation, duplicate name handling, plain text, undo, redo, reload and customization for a different patient. At 320 × 560 the menu and scrollable snippet dialog fit horizontally in both browsers. The encrypted transfer also restored a saved snippet.
- [ ] Verify real iPad Safari, including the software keyboard, optional device dictation, backgrounding, password entry, local file access, saving to Files, print pagination and VoiceOver. Browser emulation cannot establish these behaviors.
- [ ] Check current provider availability and request compatibility using explicitly authorized accounts, synthetic input and a spending limit. GitHub-hosted CI execution is also unverified.

## Technical decisions and limits

- The v1 encrypted container authenticates its version header, uses PBKDF2-SHA-256 with 600,000 iterations and a random 16-byte salt, and encrypts the original UTF-8 JSON with AES-256-GCM and a fresh 12-byte IV. Keys are non-exportable. The password is not retained. There is no password recovery.
- Only the encrypted download has this protection. Browser notes, drafts, remembered API keys and plain exports remain unencrypted. A browser may cancel a download after it starts. Check the actual file and test restoring it before removing an earlier copy.
- Parsing remains heuristic. Review patient boundaries and ambiguous matches. The AI value checks cannot establish clinical accuracy. Patient dictation and transcription require review before insertion.
- Search indexes the current textblock content on demand. It counts every match and limits the highlighted window to 401 matches for long notes. A search never joins distinct cells or paragraphs.

## Remaining risks and priorities

No known P0 or P1 software defects remain from the verified cases. The outstanding device and service checks below limit the scope of the release assessment. A small screen can require vertical scrolling inside dialogs. Native manual copy may change formatting when automatic clipboard access is blocked.

| Priority | Next action | Acceptance criterion |
| --- | --- | --- |
| P0 | Recheck recovery and attribution after any parser or persistence change | Interrupted saves retain the most recent recoverable text, and ambiguous patients remain separate |
| P1 | Run the physical iPad recovery test first | A fictional multi-patient list survives backgrounding and an encrypted Files round trip with history intact |
| P1 | Exercise live provider contracts with consent | Each provider returns a reviewable draft and leaves the original unchanged until explicit replacement |
| P2 | Test VoiceOver focus and keyboard use with long notes | Search, password errors, history and navigation are announced and reachable without a pointer |
| P3 | Review the first hosted CI run and record large-note timings on target hardware | The clean build matches the repository and the same release checks pass |
| P4 | Evaluate snippet discovery after routine use | Adding a search field is justified only if a long list slows retrieval |

### Next test on physical hardware

1. Use a clean Safari workspace with the fictional list in the README. Make a marked version, start rounding and insert a named snippet in the second patient. Check the heading and neighboring notes, then undo and redo.
2. Background Safari immediately after typing. Return and check the save state, reload the same file and compare History and text with the expected versions.
3. Download an encrypted backup to Files. Restore into a separate test workspace and compare notes, snippets, comments, tasks and version history. Keep the original workspace throughout.
4. Use VoiceOver and a keyboard to navigate the document menu, a failed password attempt, Find, patient navigation and History. Verify the handoff PDF in the iPad print preview. Record device and OS versions and any failures with fictional data only.
