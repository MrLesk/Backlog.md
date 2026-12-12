---
id: BACK-938
title: Keep mouse wheel scrolling separate from Kanban task activation
status: Done
assignee:
  - '@codex'
created_date: '2026-12-12T08:12:18Z'
updated_date: '2026-12-12T08:18:55Z'
labels: []
dependencies: []
references:
  - https://github.com/MrLesk/Backlog.md/issues/1328
  - src/ui/board.ts
  - src/test/tui-app-shell.test.ts
modified_files:
  - src/test/tui-app-shell.test.ts
  - src/ui/board.ts
type: bug
ordinal: 518000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
A wheel step in backlog board opens a task popup because the list reports wheel movement and row clicks through the same selection event. Restore scrolling while keeping single-click task opening and keyboard navigation. Check the other TUI lists for the same problem.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Scrolling up or down changes the selection in the column under the pointer without opening a task, including when another column had focus.
- [x] #2 One click still opens the chosen task whether it was highlighted or not, and Enter opens the highlighted task.
- [x] #3 A board regression test sends wheel input and the other terminal list handlers have been checked for selection changes triggering unintended actions.
- [x] #4 In move mode, a wheel step or clicking a different destination previews the move. Only clicking the visible preview or using a confirm key saves it.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Reproduce the issue on main and add a shell regression test using terminal mouse input.
2. Separate highlight changes from task opening on the board, keeping move mode and keyboard controls intact.
3. Check all other selection listeners for unwanted activation. Run the board tests, terminal checks on a compiled CLI, type checks, Biome and a code review.

Cover and fix the related move-mode bug where an inactive column has an internal selection that the user never confirmed.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Reproduced on main (3b016f4f) in a temporary project with 20 To Do tasks. A single wheel-down report over the column opened TASK-3.

Reproduced on the original compiled main in an isolated project. After previewing TASK-1 in the third position with the wheel, clicking TASK-21 in the first position of In Progress saved the old To Do position (ordinal 3500). The inactive list treated its default selection as confirmation.

Both shell regressions failed before their fixes. Both now pass with terminal mouse input. Verified the compiled macOS CLI in a temporary project with two populated columns, including off-screen scrolling, both directions, Enter, clicks on selected and unselected rows, blank space, move previews and saved destinations.

Traced the ten other selection listeners across the terminal views, shared list, and workspace views. They update previews, summaries or highlighting. Scrolling Settings left config.yml unchanged. Tasks and Overview updated their previews. Type checks, Biome, the build, 33 scoped tests, 11 interactive tests and 6 compiled CLI checks passed. Code Hygiene reported no findings in the changed lines.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
The board now uses wheel events to follow the highlighted row and row clicks to open tasks. In move mode only clicking the moving task confirms its preview. Clicking a different task previews that destination, even if the list already selected it internally. Two regression tests cover both failures. Verified with simulated mouse input in a terminal on macOS.
<!-- SECTION:FINAL_SUMMARY:END -->
