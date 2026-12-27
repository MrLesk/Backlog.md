---
id: BACK-1171
title: Mark tasks that wait for you in the terminal Kanban and Tasks
status: Done
assignee:
  - '@claude'
created_date: '2026-12-27T17:58:24Z'
updated_date: '2026-12-27T18:14:10Z'
field_updated_at:
  status: '2026-12-27T18:14:10.015Z'
  content: '2026-12-27T18:14:10.015Z'
labels: []
dependencies: []
modified_files:
  - src/cli.ts
  - src/test/tui-app-shell.test.ts
  - src/ui/board.ts
  - src/ui/components/board-column.ts
  - src/ui/components/help-popup.ts
  - src/ui/footer-content.ts
  - src/ui/superproject-tui.ts
  - src/ui/task-row.ts
  - src/ui/task-viewer-with-search.ts
  - src/ui/views/workspace-board-view.ts
type: enhancement
ordinal: 706000
workflow_history:
  - at: '2026-12-27T17:58:26Z'
    status: To Do
  - at: '2026-12-27T17:58:55Z'
    from: To Do
    status: In Progress
  - at: '2026-12-27T18:14:10Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3, 4, 5], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The Overview counts what waits for a person, and the browser marks a task with open questions on every row and card and offers a "2 waiting for you" button. The terminal Kanban and Tasks tabs mark nothing: a person only finds these tasks with the U key, which the Kanban footer does not explain and the terminal calls "Needs feedback".

A task waits when at least one of its questions has no answer (needsFeedback in src/utils/task-questions.ts). This rule stays as it is.

The selected row of a Kanban column without the focus loses its colors, because the list widget strips them from the selected row of every column. The mark needs its color there too.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 In the terminal Kanban (with and without milestone lanes) and in Tasks, a task with open questions shows an amber ? and their number right before its title, on one-line and two-line cards. Other tasks look as before.
- [x] #2 The Kanban and the task list of a workspace show the same mark.
- [x] #3 While a task waits, the Kanban and Tasks footers show [U] with the number of waiting tasks and "waiting for you". The hint is highlighted while the filter is on, and a click on it works like the key.
- [x] #4 The terminal says "Waiting for you" wherever it said "Needs feedback". The --needs-feedback flag and the JSON fields keep their names.
- [x] #5 Every row of a Kanban column without the focus keeps its colors, and the selected row of the active column looks as before.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. task-row.ts: openQuestionsMark(task) returns "?2 " in the waiting color, or nothing. The row formatter puts it right before the title of one-line rows and two-line cards and takes its width from the title. Project Kanban, lanes, Tasks and the workspace Kanban share this formatter. The workspace task list (superproject-tui.ts) draws its own rows and calls the same function.
2. footer-content.ts: formatWaitingHint(count, isFilterOn) returns "[U]2 waiting for you", as a pill while the filter is on, or nothing when no task waits and the filter is off. The Kanban, Tasks and workspace Kanban footers use it in place of the U key in the filter group and the "Needs feedback" text.
3. Rename "Needs feedback" to "Waiting for you" in the other terminal texts (pane label, empty list, help, workspace task list, title).
4. board-column.ts: turn off invertSelected of the list. The column already strips the colors of the row it marks.
5. Extend the terminal shell tests, then check a real terminal at 118 and 84 columns.
<!-- SECTION:PLAN:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Tasks with open questions show an amber `?` and their number before the title in the terminal Kanban (also with lanes and in a workspace), in Tasks and in the task list of a workspace. The Kanban and Tasks footers show `[U]2 waiting for you` while a task waits, and a pill while the filter is on. With no waiting task the hint is hidden, unless the filter is on, so that U can still turn it off.

A Kanban column without the focus no longer loses the colors of its selected row. The new test fails without this fix.

Verified with the full test suite (2319 pass, 13 skip), types, Biome, and captures of real terminals at 84, 118 and 150 columns with a project and a workspace.
<!-- SECTION:FINAL_SUMMARY:END -->
