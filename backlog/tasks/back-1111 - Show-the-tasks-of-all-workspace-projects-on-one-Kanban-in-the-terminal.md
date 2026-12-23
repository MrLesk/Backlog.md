---
id: BACK-1111
title: Show the tasks of all workspace projects on one Kanban in the terminal
status: Done
assignee:
  - '@claude'
created_date: '2026-12-23T19:39:13Z'
updated_date: '2026-12-23T20:58:47Z'
field_updated_at:
  content: '2026-12-23T20:55:57.074Z'
  status: '2026-12-23T20:58:47.775Z'
labels: []
dependencies:
  - BACK-1109
priority: medium
type: feature
ordinal: 683000
workflow_history:
  - at: '2026-12-23T19:39:17Z'
    status: In Progress
  - at: '2026-12-23T20:55:57Z'
    checked: {ac: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], dod: [1, 2, 3]}
  - at: '2026-12-23T20:58:47Z'
    from: In Progress
    status: Done
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
At a workspace root the terminal can list the tasks of all projects, but Kanban asks for one project first. BACK-1109 gave the browser one read-only board for all projects. The terminal should offer the same board with the same columns, so both show the same picture of a workspace. Moving cards on it is separate later work.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 At a workspace root with no project chosen, opening Kanban by key, Tab, click or command palette shows one board with the tasks of all readable projects and does not ask for a project. The other project tabs still ask.
- [x] #2 The columns are the same as on the Board of All tasks in the browser: they use the same merge rule, projects without tasks add no columns, and a search does not change the columns.
- [x] #3 In each column the tasks stand under the name of their project, with the projects in workspace order and the tasks in the order of the project's own board. Projects that use the same task ID stay apart.
- [x] #4 Keys and mouse select tasks and skip the project names. Enter or a click opens the task in its own project, where it can be edited.
- [x] #5 / searches while typing and U shows only tasks that need feedback, as on a project's Kanban.
- [x] #6 The board only reads: it offers no key to create, move, edit or archive a task.
- [x] #7 When not all columns fit, the board shows as many as stay readable, keeps the selected one in view and says that there are more.
- [x] #8 The board follows changes to tasks and projects while it is open and keeps the selected task.
- [x] #9 A nested workspace opened from the Overview shows the board of its own projects.
- [x] #10 The README, the help of backlog board and the keyboard help describe the shared board.
- [x] #11 At a workspace root, backlog board starts on the shared board, and backlog and backlog overview start on the Overview.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Kanban in a workspace now shows the tasks of all its projects on one board, with the same columns as the Board in the browser. backlog board starts on it at a workspace root; before, it opened the Overview because there was no shared board. The board only reads: Enter or a click opens the task in its own project.

The view is src/ui/views/workspace-board-view.ts. Its columns come from mergeWorkspaceBoardColumns, the rule the browser uses. The frame, the scrolling and the order of the tasks in a column are in src/ui/components/board-column.ts, which the Kanban of one project uses too. One thing changed there for both: a status name that does not fit in the frame of its column is cut with an ellipsis instead of running into the tasks.

The app shell used to know by tab name which views handle ?, q and Ctrl+C themselves. The Kanban tab now has two views with different needs, so a view says it with bindsHelpAndQuit.

A project that cannot be read is left out, because a printed warning would be written over the screen. The Overview shows its error. A task whose status its project does not configure is not shown, as on the board in the browser.

backlog board -m has no effect in the terminal UI, as before: milestone lanes are only in the text board that is printed without a terminal. The help now says so.

Tried with a workspace of seven projects and one of five projects with different statuses and equal task IDs, in a nested workspace, at 80x24 to 200x50.
<!-- SECTION:FINAL_SUMMARY:END -->
