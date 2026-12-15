---
id: BACK-1018
title: >-
  Ask before discarding text typed into the terminal task composer and question
  prompts
status: Done
assignee:
  - '@claude'
created_date: '2026-12-15T21:52:34Z'
updated_date: '2026-12-15T23:00:07Z'
field_updated_at:
  status: '2026-12-15T22:50:20.871Z'
  assignee: '2026-12-15T22:25:58.972Z'
  content: '2026-12-15T23:00:07.809Z'
labels: []
dependencies: []
references:
  - src/ui/components/task-composer.ts
  - src/ui/components/task-questions.ts
  - src/ui/components/confirm-popup.ts
modified_files:
  - src/ui/components/confirm-popup.ts
  - src/ui/components/task-comment.ts
  - src/ui/components/task-composer.ts
  - src/ui/components/task-questions.ts
  - src/test/tui-task-composer.test.ts
  - src/test/tui-app-shell.test.ts
type: bug
ordinal: 597000
workflow_history:
  - at: '2026-12-15T21:52:35Z'
    status: To Do
  - at: '2026-12-15T22:25:58Z'
    from: To Do
    status: In Progress
  - at: '2026-12-15T22:50:20Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3, 4, 5], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
A person who types a new task or an answer to an agent's question in the terminal loses the text with one press of Esc: the popup closes without asking. The comment box already asks "Discard this unsaved comment?" since BACK-958, which set the rule that leaving a draft requires an explicit choice. The task and draft composer and the question prompts (ask, answer, promote an answer to a decision) do not follow it. An answer can run to several paragraphs, so one stray key costs real work.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 In the new-task and new-draft composer, Esc, Cancel, the Close badge and a click outside ask whether to discard when any field was entered or changed, with the same Discard and Keep editing choice as the comment box.
- [x] #2 The ask-a-question, answer and promote-to-decision prompts ask the same question when their text was typed or changed.
- [x] #3 Keep editing returns to the same field with the text unchanged, and saving afterwards stores exactly that text.
- [x] #4 Discard closes the popup and writes nothing.
- [x] #5 A composer or prompt that is empty, or unchanged from what it opened with, closes at once.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Add confirmDiscard next to openConfirmPopup in src/ui/components/confirm-popup.ts: the Discard / Keep editing question the comment box asks; move the comment box onto it so the labels live in one place.
2. Task composer: TaskComposerController remembers the values it opened with and reports hasUnsavedInput(); cancel (Esc, Cancel, Close badge, click outside) asks through confirmDiscard when it is true, otherwise closes at once. Keep editing returns to the active field the same way a closed picker does (rename pickerOpen to childPopupOpen, share the return step).
3. promptForText (ask, answer, promote prompts): restructure like the comment box with finish/save/cancel; Esc, Cancel, Close badge and click outside ask when the trimmed text is non-empty and differs from the text it opened with; Keep editing re-reads the same input.
4. Tests: composer interaction tests for keep editing then save exactly, and Discard writes nothing; one self-contained tui-app-shell test for the question prompts (Esc, Keep editing, save stores exactly the text; Discard writes nothing; untouched prefilled promote prompt closes at once). Update existing composer tests that type and then Esc to confirm the discard.
5. Run check:types, check, focused tests, PTY tests, full suite, codehygiene.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Extended the comment box's discard question (openConfirmPopup with Discard / Keep editing) into confirmDiscard in confirm-popup.ts; the comment box, task composer and question prompts all use it, so the labels live in one place.
Composer: TaskComposerController.hasUnsavedInput() compares every field (trimmed) with how the composer opened; cancel asks only then. Keep editing returns through the same step a closed picker uses (returnFromChildPopup; pickerOpen renamed childPopupOpen because the discard question also sits over the composer).
promptForText: restructured like the comment box (finish / save / cancel). It asks when the trimmed text is non-empty and differs from the text it opened with, so the prefilled promote prompts close at once when untouched or cleared.
Messages: "Discard this unsaved task?" under the composer's own title (Create Task or Create Draft). The prompts ask "Discard this unsaved text?" under the fixed title "Unsaved text": the 44-column question popup would let its Close badge cut a prompt title that carries a long task ID.
Tests: two composer interaction tests and one question prompt test (driven through editTaskQuestions on the headless screen; driving it through the shell raced the file watcher, which repaints a saved question just before the save returns and the viewer accepts keys again). Six existing composer tests that typed and then pressed Esc now answer Discard.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
The terminal task and draft composer and the question prompts (ask, answer, promote an answer to a decision) now ask "Discard ... ?" with Discard / Keep editing before Esc, Cancel, the Close badge or a click outside throws away what was entered, as the comment box already did since BACK-958.

The question comes from one helper, confirmDiscard in src/ui/components/confirm-popup.ts, which the comment box now uses too. The composer asks when any field (text or selector) differs from how it opened; a prompt asks when its trimmed text is non-empty and differs from the text it opened with, so the prefilled promote prompts close at once when untouched. Keep editing returns to the same field with the text unchanged.

Verification: new composer tests "asks before Esc or the Close badge discards a typed title, and Keep editing keeps it for creation" and "closes without writing when Cancel is answered with Discard"; new prompt test "asks before discarding typed question text and closes an untouched promote prompt at once" (all three fail on the old code); the existing empty-composer Cancel test still closes at once with no write. check:types, Biome, the PTY TUI tests and the full suite pass, apart from the three known update-nix failures from local Node v24.

Limits: single-line prompts (titles, milestone fields, settings, searches) are unchanged by decision. The mouse paths were exercised through widget events in tests, not by clicking in a real terminal.
<!-- SECTION:FINAL_SUMMARY:END -->
