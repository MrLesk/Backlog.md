---
id: BACK-1133
title: Close a task popup with Ctrl+C in the terminal UI
status: Done
assignee:
  - '@claude'
created_date: '2026-12-24T21:26:45Z'
updated_date: '2026-12-24T21:32:02Z'
field_updated_at:
  status: '2026-12-24T21:32:02.433Z'
  assignee: '2026-12-24T21:26:52.933Z'
  content: '2026-12-24T21:31:59.967Z'
labels: []
dependencies: []
references:
  - src/ui/task-viewer-with-search.ts
modified_files:
  - src/ui/task-viewer-with-search.ts
  - src/ui/board.ts
  - src/test/tui-app-shell.test.ts
priority: low
type: bug
ordinal: 692000
workflow_history:
  - at: '2026-12-24T21:26:48Z'
    status: To Do
  - at: '2026-12-24T21:26:52Z'
    from: To Do
    status: In Progress
  - at: '2026-12-24T21:31:59Z'
    checked: {ac: [1, 2, 3], dod: [1, 2, 3]}
  - at: '2026-12-24T21:32:02Z'
    from: In Progress
    status: Done
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
In the terminal UI, Escape and q close an open task popup, but Ctrl+C does nothing. The view behind the popup ignores Ctrl+C on purpose while a popup is open, so the key has no effect at all and the program can look as if it hangs. The popup was meant to close with Ctrl+C: its frame listens for the key, but the text inside has the keyboard. The architecture reader and the Intro & Guides popup already close with all three keys.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Escape, q and Ctrl+C each close a task popup and leave the view behind it open
- [x] #2 This holds in every place that opens a task popup: Kanban, the outline, and a blocker outside the filter in Flow
- [x] #3 Without an open popup, Ctrl+C still quits the view
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Let an existing Kanban test come back from a task with q and Ctrl+C, and see it fail.
2. In createTaskPopup, bind Escape, q and Ctrl+C to the text, which has the keyboard.
3. Remove the keys on the frame, which never arrive there, and the extra keys for closing in the three places that open the popup.
4. Try the three keys in all three places before and after the change, and in a real terminal.
5. Run types, Biome and the tests.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
**Cause.** A key goes to the element that has the keyboard. In a task popup this is the text. `createTaskPopup` bound Escape, q and Ctrl+C to the frame, where no key ever arrives. Escape was bound to the text a second time, and each of the three places that open the popup added q itself. Nobody added Ctrl+C, so it was lost.

**Fix.** `createTaskPopup` now binds all three keys to the text, next to the other two ways to close the popup: the [Esc]Close badge and a click outside. The keys on the frame are gone, and so are the extra bindings in the three places that open the popup. The architecture reader already binds its keys in the same way.

**Proof.** Every combination, tried in a headless terminal before and after the change. The view behind the popup stayed open each time.

| Place | Escape and q | Ctrl+C before | Ctrl+C after |
| --- | --- | --- | --- |
| Kanban | close the popup | nothing happens | closes the popup |
| Outline, opened from Kanban | close the popup | nothing happens | closes the popup |
| Outline, opened from the task list | close the popup | nothing happens | closes the popup |
| Blocker outside the filter, opened from Flow | close the popup | nothing happens | closes the popup |

In a real terminal on macOS, pressing Ctrl+C three times had no effect before the change. Now the first Ctrl+C closes the popup and the second one ends the program.

**Test.** The Kanban test that opens a task twice now comes back with q and with Ctrl+C. Without the fix it fails at Ctrl+C, with the popup still open. Other tests still come back with Escape. The changed test passed 60 of 60 runs in 4 loops at the same time.

**Not part of this task.** After a click on the border or the title of a popup, no key works in it, not even Escape. The dark area behind the popup takes the keyboard. This has another cause and is in 9 of the 10 popups tried on Kanban, all but the command palette.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Ctrl+C now closes a task popup in the terminal UI, like Escape and q. This works in every place that opens one: Kanban, the outline, and a blocker outside the filter in Flow. The view behind stays open, and the next Ctrl+C quits it, as before.

The popup had listened for Ctrl+C on its frame, but the text inside has the keyboard. The three keys are now bound to the text in one place, `createTaskPopup`, and the places that open the popup no longer bind closing keys themselves.
<!-- SECTION:FINAL_SUMMARY:END -->
