---
id: BACK-1016
title: Add an acceptance criterion with Enter
status: Done
assignee:
  - '@claude'
created_date: '2026-12-15T21:52:32Z'
updated_date: '2026-12-15T23:59:55Z'
field_updated_at:
  status: '2026-12-15T23:49:15.519Z'
  assignee: '2026-12-15T23:35:56.554Z'
  content: '2026-12-15T23:59:55.017Z'
labels: []
dependencies: []
references:
  - src/web/components/AcceptanceCriteriaEditor.tsx
modified_files:
  - src/test/web-task-details-unsaved-navigation.test.tsx
  - src/web/components/AcceptanceCriteriaEditor.tsx
type: bug
ordinal: 595000
workflow_history:
  - at: '2026-12-15T21:52:33Z'
    status: To Do
  - at: '2026-12-15T23:35:56Z'
    from: To Do
    status: In Progress
  - at: '2026-12-15T23:49:06Z'
    checked: {ac: [1, 2, 3, 4, 5], dod: [1, 2, 3]}
  - at: '2026-12-15T23:49:15Z'
    from: In Progress
    status: Done
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
In the browser's task editor a person types into "New criterion" and presses Enter. Instead of adding the criterion the editor shows "Acceptance criteria must be a single line." The text is one line, so the message is wrong for what the person did. Only the Add button works. Other entry fields of the task editor add on Enter.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Enter in the "New criterion" field adds the typed text as a new criterion, empties the field and keeps focus in it.
- [x] #2 Enter in an empty "New criterion" field adds nothing and shows no error.
- [x] #3 Enter that confirms an input method composition adds nothing.
- [x] #4 Pasting text with line breaks is still refused with the one-line message and the typed text stays.
- [x] #5 Enter inside an existing criterion still shows the one-line message and does not split it.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. In src/web/components/AcceptanceCriteriaEditor.tsx, give the two Enter behaviours their own named handlers next to each other: the new criterion field adds the typed criterion through the existing handleAdd (the same path as the Add button, which already trims and ignores an empty entry), and an existing criterion keeps showing the one-line message. Both ignore an Enter that confirms an input method composition and both apply only to the one-line acceptance criteria list; the Definition of Done list keeps Enter as a line break, because one-line Definition of Done items are BACK-1054.
2. Existing flow followed: TaskEntryForm in TaskSections.tsx (references, modified files), where Enter in the entry field adds like the Add button; IME guard as in ColumnQuickAdd and ChipInput (nativeEvent.isComposing).
3. Confirm nothing around the field reacts to Enter: the editor sits in no form, and the task page key handlers only use Escape, Cmd/Ctrl+S and E.
4. Add two flow tests in src/test/web-task-details-unsaved-navigation.test.tsx next to the checklist entry test, in the create panel: (a) IME Enter adds nothing, Enter adds the criterion, empties the field and keeps focus without an alert, a prompt or closing the panel, and empty Enter adds nothing; (b) Enter in an existing criterion shows the one-line message without splitting it, and a pasted multi-line text is refused while the entry keeps its text. Show (a) failing before the fix.
5. Run check:types, check, the focused test and the full suite; run codehygiene on the changed lines; commit.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Existing flow followed: TaskEntryForm in TaskSections.tsx (references, modified files), where Enter in the entry field adds like the Add button. The IME guard is the one ColumnQuickAdd and ChipInput use (nativeEvent.isComposing).
Enter in the new criterion field now calls the existing handleAdd, so the Add button and Enter share one path: it trims, ignores an empty entry and keeps focus in the field. Enter in an existing criterion keeps the one-line message. Pasted line breaks are still refused by handlePaste, unchanged.
Shift+Enter in the new criterion field also adds, like any Enter in TaskEntryForm; before, it showed the one-line message.
The Definition of Done list (singleLine false) is unchanged: Enter still types a line break there. Making its items one line like criteria is BACK-1054.
Nothing around the field reacts to Enter: the editor is in no form, and the task page keys are Escape, Cmd/Ctrl+S and E only.
Verified in a real Chromium browser pane against a scratch project served from source: Enter added the criterion, emptied and kept focus on the field, no alert, page stayed in edit mode; empty Enter added nothing; Enter in an existing criterion showed the one-line message without splitting it; Enter in the Definition of Done entry still typed a line break. A real input method composition was not exercised in the browser; the jsdom test drives it with isComposing.
After review: the shared guard is named isEnterInOneLineList, because it is false for every Enter in the Definition of Done list, where Enter does type a line break.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Enter in the "New criterion" field of the browser task editor now adds the typed criterion, through the same handleAdd as the Add button: the field empties, keeps focus, and an empty field adds nothing. Before, it showed "Acceptance criteria must be a single line" for one-line text. AcceptanceCriteriaEditor.tsx now has two named Enter handlers next to each other, addCriterionOnEnter for the entry field and showOneLineMessageOnEnter for existing criteria, sharing one guard (isEnterInOneLineList) that skips an Enter confirming an input method composition and leaves the Definition of Done list alone.

Verification: two flow tests in src/test/web-task-details-unsaved-navigation.test.tsx (the Enter test failed before the fix), a mutation check that removing the composition guard fails it, a manual run in a real browser, bun run check:types, bun run check ., and the full bun run test (1912 pass; the 3 failures are the known environment-only scripts/update-nix.test.cjs ones on local Node v24).

Limits: a real input method composition was only driven through jsdom (isComposing), not typed with an actual input method; Safari, which has reported an Enter after compositionend with isComposing false, was not checked, and the editor uses the same guard as the rest of the web UI. Definition of Done items still accept line breaks; making them one line is BACK-1054.
<!-- SECTION:FINAL_SUMMARY:END -->
