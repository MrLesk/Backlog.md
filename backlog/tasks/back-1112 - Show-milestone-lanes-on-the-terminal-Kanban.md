---
id: BACK-1112
title: Show milestone lanes on the terminal Kanban
status: Done
assignee:
  - '@claude'
created_date: '2026-12-24T08:48:21Z'
updated_date: '2026-12-24T14:01:43Z'
field_updated_at:
  status: '2026-12-24T14:01:43.850Z'
  assignee: '2026-12-24T08:49:38.137Z'
  content: '2026-12-24T09:45:48.518Z'
labels:
  - tui
dependencies: []
modified_files:
  - README.md
  - src/cli.ts
  - src/core/milestone-lifecycle.ts
  - src/test/tui-app-shell.test.ts
  - src/ui/app-shell.ts
  - src/ui/board.ts
  - src/ui/components/board-column.ts
  - src/ui/components/help-popup.ts
  - src/ui/footer-content.ts
  - src/ui/task-row.ts
  - src/ui/utils/strip-tags.ts
  - src/web/components/Board.tsx
  - src/web/components/TasksPage.tsx
  - src/web/lib/lanes.test.ts
  - src/web/lib/lanes.ts
  - src/web/lib/use-milestone-lanes.ts
  - src/core/milestone-lanes.ts
  - src/test/milestone-lanes.test.ts
  - src/ui/components/board-lanes.ts
  - src/ui/components/lane-rows.ts
priority: medium
type: feature
ordinal: 684000
workflow_history:
  - at: '2026-12-24T08:48:25Z'
    status: To Do
  - at: '2026-12-24T08:49:38Z'
    from: To Do
    status: In Progress
  - at: '2026-12-24T09:45:48Z'
    checked: {ac: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], dod: [1, 2, 3]}
  - at: '2026-12-24T14:01:43Z'
    from: In Progress
    status: Done
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The browser board can group its cards into one lane per milestone. The terminal board cannot: `backlog board -m` only affects the printed text board. A person who works in the terminal therefore cannot see how far each milestone is while looking at the board.

Give the Kanban of one project the same lanes, with the same rules as the browser. Both interfaces must take the lane rules from one shared core module.

BACK-24.02 asked for this and was closed without a build. The maintainer asked for it again on 2026-12-24 and wants to see it before it is merged. Moving tasks between lanes is a separate follow-up task. The read-only Kanban of a workspace is not part of this task.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 On the Kanban of a project, G turns milestone lanes on and off. The selected task stays selected.
- [x] #2 With lanes on, the status names and task counts stand once at the top, and each lane is a line across all columns with its name, task count and progress.
- [x] #3 All columns scroll together, so the tasks of a lane always stand side by side.
- [x] #4 Lanes follow the browser rules: configured milestone order, tasks without a milestone or with an archived one in their own lane, empty lanes hidden, completed milestones folded in one group at the bottom.
- [x] #5 Up and Down also stop on lane lines. Enter or a click on a lane line folds or opens it.
- [x] #6 A search or filter opens the lanes with matches, hides the others, and leaves the normal folds as they were.
- [x] #7 Opening, editing, archiving, copying and creating tasks and Shift+H work with lanes on as they do without.
- [x] #8 M with lanes on does not start a move and says how to turn the lanes off.
- [x] #9 backlog board -m opens the board of a project with lanes on, and its help says so. The printed text board is unchanged.
- [x] #10 The browser board and the terminal board use one shared core module for the lane rules, and the browser board behaves as before.
- [x] #11 The board without lanes looks and works as before.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Move the browser's lane rules (which lanes, their order, progress, open or folded) into src/core/milestone-lanes.ts and use them in the browser board.
2. Build the rows of the terminal lanes in src/ui/components/lane-rows.ts and draw them in src/ui/components/board-lanes.ts.
3. Give the columns and the lanes one BoardView interface in src/ui/board.ts, so that each key works in both.
4. Add G, start with lanes for backlog board -m, and update the help, footer and README.
<!-- SECTION:PLAN:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
The Kanban of a project in the terminal has milestone lanes: G turns them on and off, and backlog board -m starts with them. Enter or a click folds a lane. The browser and the terminal take the lane rules from src/core/milestone-lanes.ts.

Moving tasks is off while lanes are on; M says how to turn them off. Moving tasks between lanes is a follow-up.

Also fixed on the board and the task list: braces such as {bold} in a title are shown and no longer read as formatting.

Checks: types and Biome pass, all 12 interactive terminal tests pass. The full suite had 3 failures outside this change: two piped-output tests that hit their time limit under load and pass alone, and the Git process group test, which fails the same way on main on this Mac. Lane lines and frames end in the same cell at 18 widths from 60 to 200. The browser board was compared by hand and with 20,000 random projects.
<!-- SECTION:FINAL_SUMMARY:END -->
