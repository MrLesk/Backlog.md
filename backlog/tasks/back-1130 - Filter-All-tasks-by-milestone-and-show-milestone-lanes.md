---
id: BACK-1130
title: Filter All tasks by milestone and show milestone lanes
status: Done
assignee:
  - '@claude'
created_date: '2026-12-24T20:38:15Z'
updated_date: '2026-12-24T20:59:15Z'
field_updated_at:
  content: '2026-12-24T20:59:15.792Z'
  status: '2026-12-24T20:59:15.791Z'
labels: []
dependencies: []
references:
  - BACK-1127
  - https://github.com/MrLesk/Backlog.md/issues/1376
modified_files:
  - src/commands/milestone-list.ts
  - src/core/milestone-progress.ts
  - src/file-system/watch-project-records.ts
  - src/server/index.ts
  - src/test/server-workspace.test.ts
  - src/test/web-workspace-overview.test.tsx
  - src/test/workspace-milestones.test.ts
  - src/web/components/Board.tsx
  - src/web/components/MilestoneLanes.tsx
  - src/web/components/ProjectMark.tsx
  - src/web/components/SuperprojectTasksView.tsx
  - src/web/components/TaskCard.tsx
  - src/web/components/TaskToolbar.tsx
  - src/web/components/TasksPage.tsx
  - src/web/components/WorkspaceBoard.tsx
  - src/web/components/WorkspacePage.tsx
  - src/web/components/ui/SelectPopover.tsx
  - src/web/contexts/AddressBarLocationContext.tsx
  - src/web/contexts/WorkspaceContext.tsx
  - src/web/lib/api.ts
  - src/web/lib/task-links.ts
  - src/web/lib/use-lane-mode.ts
  - src/web/lib/use-workspace-milestones.ts
  - src/web/lib/workspace-milestones.ts
  - src/web/lib/workspace-overview.ts
  - src/web/i18n/locales/en.ts
type: feature
ordinal: 691000
workflow_history:
  - at: '2026-12-24T20:38:18Z'
    status: In Progress
  - at: '2026-12-24T20:59:15Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3, 4, 5, 6, 7], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
A release often needs work in several projects of a workspace. Since BACK-1127 a milestone of the workspace can be linked to milestones of the projects, and `backlog milestone list` shows the progress of all of them together. The browser does not show this yet. Someone who wants to work with the tasks of such a release has to open the board of each project, because the page All tasks cannot be limited to a milestone.

A task can store an old title instead of the ID of its milestone, and two projects can use the same task ID. So the browser must not decide on its own which tasks belong to a milestone.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 All tasks has a milestone filter with all milestones, no milestone and the top-level rows of `backlog milestone list` for that workspace, active before completed; a milestone of another project also names the project, and a workspace without milestones shows no filter
- [x] #2 Choosing a milestone shows exactly the tasks that `backlog milestone list` counts for it, in List, Board and Flow, together with the other filters
- [x] #3 The board of All tasks has the toggle "Milestone lanes" and shows the same lanes as the board of a project, one for each top-level milestone with tasks, and stays read-only
- [x] #4 The address keeps the chosen milestone as `?milestone=m-0` or `?milestone=docs-site::m-1`, a linked milestone and no milestone can be linked too, and an unknown value shows all milestones
- [x] #5 The page updates itself when a task or a milestone of any project changes, and sends no request when nothing changed
- [x] #6 The server counts from the projects it already has open instead of reading all projects from disk again
- [x] #7 The output of `backlog milestone list --json` does not change
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Core: `MilestoneReader.countTasks` (src/core/milestone-progress.ts) also collects the IDs of the tasks it counts, by project, as `tasks` of each row. `listMilestones` returns one list in project order, so a lane keeps its place when its last task is completed; the command splits it into active and completed. A caller that has projects open can pass them, so their tasks are not read from disk again.
2. Server: `GET /workspace/api/milestones?scope=` next to the statistics route. It returns the rows of `listMilestones` for the open workspace, named as the page names its projects, and uses the open projects. Watch the milestones folder of each project, because the overview does not follow it today.
3. Browser data: one hook loads the rows after the projects are loaded and again only after a project was loaded again. One file connects the rows with the projects of the page: address value, filter, lanes.
4. Filter: a `SelectPopover` next to the project filter. The value lives in the `milestone` parameter of the page, also while a task is open over it. A link from the page to the page of a task does not carry the filter along, because the ID means another milestone there.
5. Lanes: move the lanes and the completed group of `Board.tsx` to a component both boards use, the toggle out of `TaskToolbar.tsx`, and the lane mode out of `TasksPage.tsx`. `WorkspaceBoard` draws its columns per lane.
6. Texts in nine languages. Tests over the nested workspace of `workspace-milestones.test.ts` for the core, the route in `server-workspace.test.ts`, and the page in `web-workspace-overview.test.tsx`.
7. Compiled build in the demo workspace: filter, lanes, links, live updates, light and dark, narrow window. Measure a changed task with 6000 tasks, with and without Git.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
The tasks of a milestone are collected in `MilestoneReader.countTasks` (src/core/milestone-progress.ts), where they are counted. The browser connects these rows with the projects of the page in src/web/lib/workspace-milestones.ts, by the place of a project in the workspace, because two projects can have the same key.

Measured with the compiled build and 6000 tasks in 4 projects. After a changed task the new route answers in 9 to 20 ms, with and without Git. Without open projects it takes 125 to 213 ms.

In a project without Git, a changed milestone file did not reach the overview before. The overview now watches the milestones folder too. In a project with Git, the check of the branches already noticed it.

The full suite passed except for the known random test that hard-kills a Git process group. It passes alone, and this change does not touch its code.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
All tasks has a milestone filter and milestone lanes that use the counts of `backlog milestone list`. A shared milestone brings together the tasks of all its projects, and milestones of different projects stay separate. The address keeps the milestone, so pages can link to it. The lanes, their toggle and the lane mode are now shared by both boards. Checked with tests over a nested workspace, and by hand in the compiled build: keyboard, long titles, 20 milestones, a phone width, light and dark. The JSON output of the command is identical to the one of main.
<!-- SECTION:FINAL_SUMMARY:END -->
