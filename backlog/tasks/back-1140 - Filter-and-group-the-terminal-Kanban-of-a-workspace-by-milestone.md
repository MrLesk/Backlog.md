---
id: BACK-1140
title: Filter and group the terminal Kanban of a workspace by milestone
status: Done
assignee:
  - '@claude'
created_date: '2026-12-25T08:06:04Z'
updated_date: '2026-12-25T10:13:33Z'
field_updated_at:
  status: '2026-12-25T09:23:37.506Z'
  content: '2026-12-25T10:13:33.144Z'
labels: []
dependencies: []
references:
  - BACK-1112
  - BACK-1130
  - https://github.com/MrLesk/Backlog.md/issues/1376
modified_files:
  - CLI-INSTRUCTIONS.md
  - groma/systems/backlog-md/containers/backlog-cli/components/milestones.md
  - >-
    groma/systems/backlog-md/containers/backlog-cli/components/terminal-widgets.md
  - >-
    groma/systems/backlog-md/containers/backlog-cli/components/terminal-workspace.md
  - src/cli.ts
  - src/core/superproject-queries.ts
  - src/test/tui-app-shell.test.ts
  - src/ui/app-shell.ts
  - src/ui/board.ts
  - src/ui/components/board-column.ts
  - src/ui/components/board-lanes.ts
  - src/ui/components/filter-header.ts
  - src/ui/components/filter-popup.ts
  - src/ui/components/help-popup.ts
  - src/ui/components/lane-rows.ts
  - src/ui/views/workspace-board-view.ts
  - src/ui/views/workspace-milestones-view.ts
  - src/web/components/SuperprojectTasksView.tsx
  - src/web/components/WorkspaceBoard.tsx
  - src/web/lib/workspace-milestones.ts
  - src/core/workspace-milestone-lanes.ts
  - src/ui/milestone-title.ts
  - src/ui/views/workspace-board-cards.ts
  - src/ui/views/workspace-board-columns.ts
type: feature
ordinal: 695000
workflow_history:
  - at: '2026-12-25T08:06:14Z'
    status: In Progress
  - at: '2026-12-25T09:23:37Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
A milestone of a workspace can be linked to milestones of its projects, and `backlog milestone list` shows the progress of all of them together. In the browser, the board of All tasks can be limited to such a milestone and grouped by milestone (BACK-1130). The Kanban of one project in the terminal can do both too (BACK-1112). The Kanban of a workspace in the terminal can do neither, so someone who follows a release across projects there has to open the board of each project. The maintainer asked on 2026-12-25 to add both.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 On the Kanban of a workspace, G turns milestone lanes on and off. The choice stays for the session, also on the Kanban of a project, and backlog board -m at a workspace root starts with lanes
- [x] #2 The lanes, their order, tasks and progress are those of the board of All tasks in the browser: one lane for each top-level row of milestone list that has tasks, No milestone first, completed milestones folded in a group at the bottom
- [x] #3 A lane line shows title, number of tasks and progress as on the Kanban of a project, and names the project of a milestone that does not belong to the open workspace
- [x] #4 Inside a lane the tasks stand in their status columns under the names of their projects, without an empty line directly below the lane line
- [x] #5 I and a click on Milestone filter the board by All, No milestone or a listed milestone, active before completed. The board then shows the tasks that the row of milestone list counts, with and without lanes and together with the search and U
- [x] #6 A search or filter opens the lanes with matches, hides the others, keeps the normal folds and does not change the status columns. A milestone filter opens its lane directly, also when the milestone is completed
- [x] #7 Keys and mouse with lanes work as on the Kanban of a project, project names are never selected, and Enter or a click opens the task in its project
- [x] #8 With lanes and too many columns, the board shows as many as stay readable, keeps the selected one in view and says which ones it shows
- [x] #9 The board follows changes to tasks, milestones and links of all projects, keeps the selected task in its lane and the folds, and does not close or change an open filter list
- [x] #10 Footer, keyboard help, the help of backlog board and CLI-INSTRUCTIONS.md describe the lanes and the filter
- [x] #11 Browser and terminal use one core rule for the milestones of a workspace, both terminal boards use one implementation of the lanes, and one refresh reads the tasks of each project once
- [x] #12 The Kanban of a project, the Kanban of a workspace without lanes and filter, and the page All tasks behave as before
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Move the rules for the milestones of a workspace (which tasks a milestone counts, which lanes there are) from src/web/lib/workspace-milestones.ts to a file in src/core that the browser can load. The page All tasks keeps its own names and addresses of milestones.
2. Read each project once per refresh: collectSuperprojectTasks takes the same open projects as listMilestones.
3. Make lane-rows.ts and board-lanes.ts work for any card: the caller gives the lanes, an identity for each card, the text of a card and optional project headings. What only a move needs becomes one optional part that board.ts passes. The columns that fit are chosen by one function for both ways to draw the workspace board.
4. Give the columns of the workspace board their own file with the same interface as the lanes (BoardView), so every key is bound once.
5. Add G, I, the milestone in the filter header, footer, help and the session-wide lane mode to the workspace board.
6. Update the help of backlog board and one sentence in CLI-INSTRUCTIONS.md.
7. Tests in tui-app-shell.test.ts, captures in several sizes and themes, time with a big workspace before and after.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Rules: src/core/workspace-milestone-lanes.ts decides which tasks a listed milestone counts, which tasks have no milestone, which lanes there are and their progress. The page All tasks and the Kanban of a workspace both use it. src/ui/components/board-lanes.ts and lane-rows.ts draw the lanes of both terminal boards for any kind of card; the caller gives the lanes, the identity and the text of a card. What only a move needs is one optional part that board.ts passes.

A card is identified by the tree path of its project and the task ID, because two projects can use the same task ID and the same key.

The value of the milestone filter is a reference to the milestone, and the header and the list show its title. Two milestones with the same title that are not linked stay apart.

One refresh opens each project once (openWorkspaceProjects) and reads tasks and milestones from it. With 12 projects and 1800 tasks a refresh needs about 0.36 s of processor time, before the change 0.26 s, and about 0.55 s if each read opened the projects itself.

Limit: the filter list is about 56 columns wide, so a very long title hides the name of its project there. The lane line keeps both.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
The Kanban of a workspace in the terminal UI now has milestone lanes (G, or backlog board -m) and a milestone filter (I, or a click on Milestone), with the same rules as the page All tasks in the browser and the same look and keys as the Kanban of one project. Tasks of linked milestones stand together in one lane, and a milestone of another project names that project. The board still only reads.

Verified with four new tests that fail without the change (lanes and folding, filter with and without lanes, more columns than fit, live updates), the interactive terminal checks, and by hand in scratch workspaces at 80x24, 110x30 and 170x48, light, dark and without color. The screens of the Kanban of one project were identical before and after. In the full test run on a very busy Mac, 2157 tests passed and 29 failed in 11 other files, 27 of them at the 10 second limit. All 11 files passed in a second run with a longer limit.
<!-- SECTION:FINAL_SUMMARY:END -->
