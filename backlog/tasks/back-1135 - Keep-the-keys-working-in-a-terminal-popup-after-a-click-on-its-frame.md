---
id: BACK-1135
title: Keep the keys working in a terminal popup after a click on its frame
status: Done
assignee:
  - '@claude'
created_date: '2026-12-24T21:37:27Z'
updated_date: '2026-12-24T21:58:34Z'
field_updated_at:
  status: '2026-12-24T21:58:34.096Z'
  content: '2026-12-24T21:58:30.577Z'
labels: []
dependencies: []
references:
  - src/ui/components/filter-popup.ts
  - src/ui/task-viewer-with-search.ts
modified_files:
  - src/ui/task-viewer-with-search.ts
  - src/ui/components/filter-popup.ts
  - src/test/tui-app-shell.test.ts
priority: medium
type: bug
ordinal: 692000
workflow_history:
  - at: '2026-12-24T21:37:30Z'
    status: To Do
  - at: '2026-12-24T21:37:37Z'
    from: To Do
    status: In Progress
  - at: '2026-12-24T21:58:30Z'
    checked: {ac: [1, 2], dod: [1, 2, 3]}
  - at: '2026-12-24T21:58:34Z'
    from: In Progress
    status: Done
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
In the terminal UI, a click on the border or the title of an open popup turns its keys off. Escape, q, Ctrl+C and all other keys then do nothing, so the program looks frozen. Only a click on [Esc]Close, outside the popup or into its text helps, and nothing on the screen says so. This happens in 9 of the 10 popups tried on Kanban, all but the command palette, and in every release since 2.0.0. The dark area behind a popup accepts clicks, so that a click outside can close the popup. A click on the frame lands on this area too, and the terminal library then gives it the keyboard.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 After a click on its border or title, Escape still closes each of these popups: task, help, outline, Flow, filter, archive question, copy menu, guides and new task
- [x] #2 A click outside still closes each of these popups
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Click the frame of every popup on Kanban in a headless terminal and note which ones ignore Escape afterwards.
2. Let the Kanban test that opens and closes popups with clicks also click a title and press Escape, for the task popup and for the help popup. See it fail.
3. Set autoFocus: false on the clickable area behind the popup, in createTaskPopup and in createPopupChrome, as the palette and the footer already do.
4. Measure all popups again, also with a click outside, and try the change in a real terminal.
5. Look for other clickable parts inside the popups that take the keyboard. Report them without changing them.
6. Run types, Biome and the terminal UI tests.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
**Cause.** The dark area behind a popup accepts clicks, so that a click outside can close the popup. The frame of the popup does not accept clicks, so a click on its border or title lands on the dark area. The click handler there sees that the click is inside the popup and rightly does nothing. But the terminal library gives the keyboard to every clickable element that is clicked, unless its option `autoFocus` is `false`. So the dark area got the keyboard, and it knows no keys. This came with mouse support in 2.0.0 (BACK-911).

**Fix.** There are two such dark areas: one in `createTaskPopup`, and one in `createPopupChrome`, which all other popups except the command palette use. Both now set `autoFocus: false`, so the keyboard stays in the popup. The command palette, the footer and the [Ctrl+G]Architecture button already use the same option.

**Proof.** Ten popups, opened from Kanban in a headless terminal before and after the change. Each got a click on the title and on all four borders, and Escape after each click.

| Popup | Escape before | Escape after | Click outside, before and after |
| --- | --- | --- | --- |
| Task, help, outline, Flow, type filter, archive question, copy menu, guides, new task | nothing happens | closes the popup | closes the popup |
| Command palette | closes the popup | closes the popup | closes the popup |

In a real terminal on macOS, the same nine popups ignored Escape, q and Ctrl+C after a click on the title or the border. Now Escape closes all nine, and a click outside still does too. With unsaved text in a new task, a comment or a question, a click outside still asks first, and typing goes on after "Keep editing".

**Test.** The Kanban test that opens and closes popups with clicks now also clicks the title of the task popup and of the help popup, and then presses Escape. The help popup stands for all popups that use `createPopupChrome`. If one of the two lines is missing, the test fails with that popup still open. It passed 240 of 240 runs in 4 loops at the same time.

**Not part of this task.** Some clickable parts inside the popups take the keyboard in the same way, before and after this change: the text of the help popup, an empty spot of the new task form, hints in the bottom row of several popups, and the text field for a question. The worst case is in the comment popup: after a click on [Tab]Switch field, a click on [Esc]Close ends the whole program, and the typed comment is lost.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
The keys of a popup in the terminal UI keep working after a click on its border or title. Escape then closes the popup, as it does without the click. This holds for the task popup and for all popups built with `createPopupChrome`, for example help, outline, Flow, filters, copy menu, guides and new task. A click outside still closes them.

The click landed on the dark area behind the popup, and the terminal library gave this area the keyboard. Both places that create such an area now tell the library not to do that.
<!-- SECTION:FINAL_SUMMARY:END -->
