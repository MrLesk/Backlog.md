---
id: BACK-1109
title: Show the tasks of all workspace projects on one board in the browser
status: In Progress
assignee:
  - '@claude'
created_date: '2026-12-23T17:46:25Z'
updated_date: '2026-12-23T17:47:17Z'
field_updated_at:
  content: '2026-12-23T17:47:17.328Z'
labels: []
dependencies: []
references:
  - https://github.com/MrLesk/Backlog.md/issues/1367
  - src/web/components/SuperprojectTasksView.tsx
  - src/utils/terminal-status.ts
priority: high
type: feature
ordinal: 682000
workflow_history:
  - at: '2026-12-23T17:46:27Z'
    status: In Progress
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
A workspace shows the tasks of all its projects as a List and a Flow, but not as a board. To see a board, a person has to open one project at a time (GitHub issue 1367). The projects of a workspace can use different statuses, so the board has to merge their columns. The maintainer decided how: the first statuses share the first column, the last statuses share the last column, and the statuses in between match by name, otherwise by order. The first version only reads: a card opens its task, where the status can be changed. Dragging cards and a shared board in the terminal are separate later work.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 All tasks offers Board next to List and Flow, at the workspace root and in a nested workspace, and shows the tasks of every project in shared status columns
- [ ] #2 The first statuses of all projects share the first column and the last statuses share the last column, and different names are joined, for example Done/Completed
- [ ] #3 Statuses in between share a column when their names match without regard to case, and the others keep the order of their project, with earlier projects first: a,b,c,d,e with a,b,c gives a, b, c, d, c/e, and a,b,c,d,e with a,c,f,g,h gives a, b, c, d, f, g, e/h
- [ ] #4 The first column only holds tasks in the first status of their project and the last column only tasks in the last status of their project, even when another project uses the same name in between
- [ ] #5 Every card names its project and opens the task of that project, also when two projects use the same task ID, and so do its parent link and its subtasks
- [ ] #6 Inside a column the cards follow the order of the projects, and the cards of one project keep the order of its own board
- [ ] #7 The search, Ready, Waiting for you and project filters work on the board, and the columns come from the projects the project filter keeps
- [ ] #8 The board only reads: no card can be dragged, selected or added there
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 bun run check:types passes when TypeScript touched
- [ ] #2 bun run check . passes when formatting/linting touched
- [ ] #3 bun test (or scoped test) passes
- [ ] #4 Compare the board in a browser with mixed statuses and equal task IDs, in light and dark, at wide and narrow widths
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Add one core function that merges the statuses of several projects into board columns and says which column a task of a project belongs to. The terminal can use the same function later. Test it with the maintainer's two examples, equal names that differ in case, and a name that is a middle status in one project and the last or first in another.
2. Add a read-only board component for the workspace. It reuses TaskCard, and the column frame of the project board, and gives every group of cards the project it belongs to, so task links, parent links and subtasks open the right project.
3. Offer Board in the layout control of All tasks and feed it the filtered tasks. Show the project's name on each card.
4. Extend the workspace page test for the board, update the workspace section of the README, and compare in a browser with a demo workspace.
<!-- SECTION:PLAN:END -->
