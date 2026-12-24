---
id: BACK-1137
title: Show and edit all milestones of a workspace in the terminal UI
status: Done
assignee:
  - '@claude'
created_date: '2026-12-24T22:27:10Z'
updated_date: '2026-12-24T23:20:16Z'
field_updated_at:
  content: '2026-12-24T23:20:16.264Z'
  status: '2026-12-24T23:20:16.264Z'
labels: []
dependencies: []
references:
  - BACK-1127
  - BACK-1134
  - https://github.com/MrLesk/Backlog.md/issues/1376
modified_files:
  - CLI-INSTRUCTIONS.md
  - groma/systems/backlog-md/containers/backlog-cli/components/milestones.md
  - >-
    groma/systems/backlog-md/containers/backlog-cli/components/terminal-milestones.md
  - >-
    groma/systems/backlog-md/containers/backlog-cli/components/terminal-widgets.md
  - src/core/milestone-progress.ts
  - src/core/superproject-queries.ts
  - src/test/tui-app-shell.test.ts
  - src/ui/app-shell.ts
  - src/ui/components/filter-popup.ts
  - src/ui/components/help-popup.ts
  - src/ui/task-row.ts
  - src/ui/views/docs-view.ts
  - src/ui/views/milestones-view.ts
  - src/ui/views/workspace-board-view.ts
  - src/web/components/MilestoneDialog.tsx
  - src/web/hooks/useMilestoneActions.tsx
  - src/web/lib/workspace-milestones.ts
  - src/ui/components/live-rows.ts
  - src/ui/components/text-popup.ts
  - src/ui/views/milestone-actions.ts
  - src/ui/views/milestone-panes.ts
  - src/ui/views/workspace-milestones-view.ts
  - src/utils/milestone-projects.ts
type: feature
ordinal: 693000
workflow_history:
  - at: '2026-12-24T22:27:12Z'
    status: In Progress
  - at: '2026-12-24T23:20:16Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The browser shows all milestones of a workspace and can change them (BACK-1134). In the terminal UI, the Milestones tab of a workspace still asks for a project first, so nobody can see the progress of a release across projects there, or create a workspace milestone and choose its projects. People who work in the terminal have to use the command line for that. This task gives the tab of the workspace the same rows and actions as the page All milestones in the browser.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 While a workspace is open, the tab Milestones shows the milestones of the whole workspace and asks for no project, by key 4, Tab, a click, the command palette and from Statistics, also in a nested workspace
- [x] #2 The left pane has the rows of milestone list in the same order, linked milestones indented on every level, with progress and the project's name; archived linked milestones and links that cannot be followed say so
- [x] #3 The filter Active, Completed, Archived works as in the project's tab, and Archived has the rows of milestone list --archived
- [x] #4 The right pane shows title, project, due date and progress, and exactly the tasks that the row counts, under the names of their projects; Enter or a click opens a task in its project
- [x] #5 N creates a workspace milestone and links the checked projects, as milestone add --link does; without a linkable project the question about projects is left out
- [x] #6 E changes title, due date and linked projects in one save, a project with a broken link can be unchecked, an edit without a change writes nothing, and Esc at any question changes nothing
- [x] #7 Archive, Remove, Restore and Delete work as in the project's tab and change nothing in linked projects; only milestones of the open workspace can be changed
- [x] #8 R opens Switch Project and the chosen project opens on its Milestones tab; strip, footer and help show the keys that work
- [x] #9 The whole answer of an action and a long error can be read in a terminal of 80 columns
- [x] #10 The tab follows changes in the files of all projects, keeps the selected milestone and pane, and never closes or changes an open question
- [x] #11 A project's own Milestones tab behaves as before
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Core (src/core/milestone-progress.ts): `listMilestonesWithTasks` returns the rows with the tasks they count, so one refresh reads each project once. `listMilestones` keeps its answer and is built from it. The scope of a list can say that an unreadable project is left out without a warning.
2. One rule for the projects of the milestone dialog: the part of `projectField` that the browser and the terminal need moves to src/utils. The special case of a nested page stays in the browser.
3. Terminal: the two panes and the questions with their actions move out of src/ui/views/milestones-view.ts, so both Milestones tabs use them. The project tab keeps its look and behavior.
4. New view src/ui/views/workspace-milestones-view.ts next to workspace-board-view.ts, opened by the app shell while a workspace is open. It follows changes with `watchTerminalWorkspace` and reads its rows again after its own actions.
5. The list with several choices identifies a choice by a value, because two projects can have the same name. A message popup shows an answer that does not fit on one line.
6. Help, CLI-INSTRUCTIONS.md, tests for the tab in src/test/tui-app-shell.test.ts, checks by hand in several sizes and themes.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Where each rule lives:
- Rows and counted tasks: `listMilestonesWithTasks` in src/core/milestone-progress.ts. `listMilestones` is the same rows with task IDs, so the server and `milestone list --json` answer as before.
- Projects of the question: `milestoneProjectField` in src/utils/milestone-projects.ts, for the browser and the terminal. The special case of a nested page stays in src/web/lib/workspace-milestones.ts.
- Questions and actions: src/ui/views/milestone-actions.ts. Panes, filter and focus: src/ui/views/milestone-panes.ts. Both Milestones tabs use them.
- Which keys work: `currentActions` in src/ui/views/workspace-milestones-view.ts. The strip, the footer and the keys all follow this one list.
- Selection during live updates: src/ui/components/live-rows.ts. It selects by what a row stands for and not by its number.

The project tab now saves an edit with `editMilestone`. Without linked projects this is the same as `renameMilestone`.

Limits:
- At 80 columns a long title and the name of its project are shortened in the row. The right pane shows the project in full.
- A second project with the same key, for example `shop/web` next to `web`, is counted but cannot be opened. Enter on its task shows the reason. Its files are not watched, so its changes show with the next refresh.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
The Milestones tab of a workspace now shows the milestones of all its projects instead of asking for a project. Linked milestones stand below their milestone on every level, with progress, archived links and the reason of a link that cannot be followed. The right pane lists exactly the counted tasks under the names of their projects, and a task opens in its project. People can create, edit, archive, remove, restore and delete a milestone of the workspace there, and choose its linked projects. `R` opens a project on its own Milestones tab.

Verification: four new tests in src/test/tui-app-shell.test.ts cover the rows on every level, opening a task, creating and editing with a broken link, live updates with an open question, and archive, restore and `R`. All four fail when the tab asks for a project again, and seven other deliberate errors were each caught. The full suite passes (1872 and 310 tests), as do the 12 interactive terminal tests. By hand: 80x24, 110x30 and 170x48, dark, light and no color, long and wide titles, 20 milestones, 15 projects in the question, a workspace without milestones or without a linkable project, a nested workspace and the mouse. Screen texts of the project tab and of the help popups are identical before and after the change.
<!-- SECTION:FINAL_SUMMARY:END -->
