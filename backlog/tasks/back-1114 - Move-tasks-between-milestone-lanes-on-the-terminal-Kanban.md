---
id: BACK-1114
title: Move tasks between milestone lanes on the terminal Kanban
status: Done
assignee:
  - '@claude'
created_date: '2026-12-24T14:53:10Z'
updated_date: '2026-12-24T15:34:21Z'
field_updated_at:
  content: '2026-12-24T15:25:52.060Z'
  status: '2026-12-24T15:34:21.998Z'
labels:
  - tui
dependencies:
  - BACK-1112
modified_files:
  - README.md
  - src/core/backlog.ts
  - src/test/core-move-tasks-to-status.test.ts
  - src/test/tui-app-shell.test.ts
  - src/ui/board.ts
  - src/ui/components/board-column.ts
  - src/ui/components/board-lanes.ts
  - src/ui/components/lane-rows.ts
  - src/ui/footer-content.ts
priority: medium
type: feature
ordinal: 685000
workflow_history:
  - at: '2026-12-24T14:53:13Z'
    status: In Progress
  - at: '2026-12-24T15:25:52Z'
    checked: {ac: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], dod: [1, 2, 3]}
  - at: '2026-12-24T15:34:21Z'
    from: In Progress
    status: Done
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
With milestone lanes on, M in the terminal only says to turn the lanes off first. In the browser, dropping a task into another lane changes its milestone. The terminal must offer the same with M, following the rules of the browser board. The maintainer asked for this on 2026-12-24 after BACK-1112 and wants to see it before it is merged. The read-only Kanban of a workspace is not part of this task.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 With lanes on, M on a task starts a move, and the footer and help no longer say that lanes must be off.
- [x] #2 Up and Down move the task through its column and on into the open lane above or below. Left and Right change the column and stay in the lane. Folded lanes are skipped.
- [x] #3 Enter or M saves the status, the position in the lane and the milestone of the lane together. The lane without a milestone clears the milestone.
- [x] #4 A move inside its own lane leaves the milestone of the task as it is, also when that milestone is archived.
- [x] #5 Escape puts the task back. Escape and a confirm in the same place write nothing.
- [x] #6 The lane a task comes from stays visible during the move, also when it was the only task there.
- [x] #7 Shift+Up, Shift+Down and Shift+M select more tasks as without lanes, and the whole selection lands in the lane as one block.
- [x] #8 The mouse works during a move as without lanes: a click chooses the place, a click on the moving task confirms, and the wheel moves it.
- [x] #9 Active filters, tasks from other branches and unchecked acceptance criteria are handled as without lanes.
- [x] #10 Moving tasks on the board without lanes works as before.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Let a move in src/ui/board.ts know the lane it goes to, so that the preview, the selection of more tasks and the saved order use the tasks of that lane. Without lanes they use the whole column, as today.
2. Let the lane board (src/ui/components/board-lanes.ts, lane-rows.ts) say which open lane is above or below, draw the moving tasks, and pass clicks and the wheel to the move.
3. Save with Core.reorderTask and Core.moveTasksToStatus. Name the milestone only when the lane changes.
4. Remove the note and the footer option that turned M off while lanes are on.
5. Test the supported flows in the terminal app tests, then try it by hand in the demo shop.
<!-- SECTION:PLAN:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
With milestone lanes on, M now moves tasks in the terminal: Up and Down carry them through the column and into the next open lane, Left and Right change the column, and the milestone of the lane is saved together with the status and the position. Selections, the mouse and Escape work as without lanes.

The rule for the milestone is in Core, not in the terminal: a moved task gets the milestone of the lane only when it comes from another lane. This also fixes the browser board, where a drop inside the lane "No milestone" removed the archived milestone of a task.

Without lanes one detail changed: Escape during Shift+Up/Down selects the task that was being moved, no longer the highlighted one.

Not part of this task: a selection dropped into a lane in the browser can land at the top of the lane instead of at its end, when tasks there have an archived milestone or store the title of the milestone. This was so before.
<!-- SECTION:FINAL_SUMMARY:END -->
