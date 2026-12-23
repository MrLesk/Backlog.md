---
id: BACK-1109
title: Show the tasks of all workspace projects on one board in the browser
status: Done
assignee:
  - '@claude'
created_date: '2026-12-23T17:46:25Z'
updated_date: '2026-12-23T18:00:07Z'
field_updated_at:
  content: '2026-12-23T18:00:07.946Z'
  status: '2026-12-23T18:00:07.946Z'
labels: []
dependencies: []
references:
  - https://github.com/MrLesk/Backlog.md/issues/1367
  - src/web/components/SuperprojectTasksView.tsx
  - src/utils/terminal-status.ts
modified_files:
  - README.md
  - src/core/workspace-board.ts
  - src/utils/terminal-status.ts
  - src/web/components/WorkspaceBoard.tsx
  - src/web/components/BoardColumn.tsx
  - src/web/components/Board.tsx
  - src/web/components/TaskColumn.tsx
  - src/web/components/TaskCard.tsx
  - src/web/components/SuperprojectTasksView.tsx
  - src/web/lib/task-nesting.ts
  - src/test/workspace-board.test.ts
  - src/test/web-workspace-overview.test.tsx
priority: high
type: feature
ordinal: 682000
workflow_history:
  - at: '2026-12-23T17:46:27Z'
    status: In Progress
  - at: '2026-12-23T18:00:06Z'
    checked: {ac: [1, 2, 3, 4, 5, 6, 7, 8], dod: [1, 2, 3, 4]}
  - at: '2026-12-23T18:00:07Z'
    from: In Progress
    status: Done
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
A workspace shows the tasks of all its projects as a List and a Flow, but not as a board. To see a board, a person has to open one project at a time (GitHub issue 1367). The projects of a workspace can use different statuses, so the board has to merge their columns. The maintainer decided how: the first statuses share the first column, the last statuses share the last column, and the statuses in between match by name, otherwise by order. The first version only reads: a card opens its task, where the status can be changed. Dragging cards and a shared board in the terminal are separate later work.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 All tasks offers Board next to List and Flow, at the workspace root and in a nested workspace, and shows the tasks of every project in shared status columns
- [x] #2 The first statuses of all projects share the first column and the last statuses share the last column, and different names are joined, for example Done/Completed
- [x] #3 Statuses in between share a column when their names match without regard to case, and the others keep the order of their project, with earlier projects first: a,b,c,d,e with a,b,c gives a, b, c, d, c/e, and a,b,c,d,e with a,c,f,g,h gives a, b, c, d, f, g, e/h
- [x] #4 The first column only holds tasks in the first status of their project and the last column only tasks in the last status of their project, even when another project uses the same name in between
- [x] #5 Every card names its project and opens the task of that project, also when two projects use the same task ID, and so do its parent link and its subtasks
- [x] #6 Inside a column the cards follow the order of the projects, and the cards of one project keep the order of its own board
- [x] #7 The search, Ready, Waiting for you and project filters work on the board, and the columns come from the projects the project filter keeps
- [x] #8 The board only reads: no card can be dragged, selected or added there
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
- [x] #4 Compare the board in a browser with mixed statuses and equal task IDs, in light and dark, at wide and narrow widths
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Add one core function that merges the statuses of several projects into board columns and says which column a task of a project belongs to. The terminal can use the same function later. Test it with the maintainer's two examples, equal names that differ in case, and a name that is a middle status in one project and the last or first in another.
2. Add a read-only board component for the workspace. It reuses TaskCard, and the column frame of the project board, and gives every group of cards the project it belongs to, so task links, parent links and subtasks open the right project.
3. Offer Board in the layout control of All tasks and feed it the filtered tasks. Show the project's name on each card.
4. Extend the workspace page test for the board, update the workspace section of the README, and compare in a browser with a demo workspace.
<!-- SECTION:PLAN:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
All tasks now offers List, Board and Flow. The Board shows the tasks of every project of a workspace in shared status columns and only reads: a click opens the task in its own project.

The column rule is mergeWorkspaceBoardColumns in src/core/workspace-board.ts, so a shared board in the terminal can use it later. The position of a status in its own project decides the column, so the last column only holds finished tasks even when another project uses the same name in between. A project without tasks adds no columns, because an empty workspace root would otherwise always add its default ones. A task whose status its project does not configure is not shown, as on the board of one project; the List shows it.

BoardColumn.tsx holds the column frame that the board of one project and the shared board both use. Two small things changed there for both: a long title makes the column header taller instead of running over the cards, and a title can wrap after a slash.

When projects share no middle status, the middle columns of the first project all come before those of the next one, so the order of the projects in the workspace decides the order of the columns.

Verified in a browser with five demo projects with different statuses and equal task IDs, in a nested workspace, in light and dark, at 390px to 1600px, and with copies of the Backlog.md and Groma repositories (646 tasks).
<!-- SECTION:FINAL_SUMMARY:END -->
