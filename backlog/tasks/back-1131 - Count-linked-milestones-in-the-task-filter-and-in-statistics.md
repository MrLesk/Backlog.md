---
id: BACK-1131
title: Count linked milestones in the task filter and in statistics
status: Done
assignee:
  - '@claude'
created_date: '2026-12-24T20:40:05Z'
updated_date: '2026-12-24T21:22:36Z'
field_updated_at:
  status: '2026-12-24T20:56:01.035Z'
  content: '2026-12-24T21:22:36.516Z'
labels: []
dependencies:
  - BACK-1127
references:
  - https://github.com/MrLesk/Backlog.md/issues/1376
modified_files:
  - CLI-INSTRUCTIONS.md
  - groma/systems/backlog-md/containers/backlog-cli/components/milestones.md
  - src/cli.ts
  - src/commands/task-flow.ts
  - src/core/milestone-lifecycle.ts
  - src/core/milestone-links.ts
  - src/core/milestone-progress.ts
  - src/core/statistics-loader.ts
  - src/core/statistics-model.ts
  - src/core/statistics-time.ts
  - src/core/statistics.ts
  - src/core/superproject-queries.ts
  - src/core/workspace-milestone-filter.ts
  - src/formatters/statistics-plain-text.ts
  - src/guidelines/cli-instructions/workspace.md
  - src/test/web-statistics-studio.test.tsx
  - src/test/workspace-milestones.test.ts
  - src/ui/statistics-tui-model.ts
  - src/web/components/StatisticsSections.tsx
priority: medium
type: enhancement
ordinal: 691000
workflow_history:
  - at: '2026-12-24T20:40:11Z'
    status: In Progress
  - at: '2026-12-24T20:56:01Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3, 4, 5, 6, 7], dod: [1, 2, 3]}
  - at: '2026-12-24T20:56:20Z'
    checked: {ac: [7]}
  - at: '2026-12-24T21:22:36Z'
    checked: {ac: [7]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
A milestone of a workspace can be linked to a milestone in each project (BACK-1127), but only `milestone list` counts the linked ones. `task list -m`, `task flow -m` and the statistics still look at each project alone. So a release misses the tasks of a project that gave its milestone another title, its row in the statistics counts only the tasks of the workspace itself, and nobody can see which project a milestone in the statistics is from.

This is the next step of GitHub issue 1376. Pages of the browser, the Milestones tab of the terminal UI and `backlog board` follow later.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 In a workspace, task list -m and task flow -m also list the tasks of the milestones that are linked to a milestone they find, on every level, also when the terminal view shows only one project
- [x] #2 The closest title is used only when no project of the read has a milestone with exactly this ID or title. A value that only tasks name counts as a milestone
- [x] #3 The statistics row of a milestone with links counts the tasks of its linked milestones once, and its forecast uses the pace of the projects whose tasks it counts. No other number changes
- [x] #4 In the statistics of a workspace, every milestone names its project in plain text, in the terminal UI and in the browser, also a milestone without tasks
- [x] #5 In the browser, the link of a milestone row opens the tasks of the project that has the milestone
- [x] #6 A single project and a workspace without links keep their results, apart from the project names in statistics and the rule for the closest title
- [x] #7 The milestone list, the task filter and the statistics use one function for the milestones that a milestone counts, and task list and task flow share one filter
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. src/core/milestone-links.ts: `countedMilestones` answers which milestones a milestone counts: itself and its unique links without the broken ones.
2. New src/core/workspace-milestone-filter.ts: the `-m` filter for a read of several projects. It looks the value up in every project, uses the closest title only when no project has the milestone, and adds the counted milestones. It needs the tasks the command has already read and the milestone files.
3. `collectSuperprojectTasks` (task list) and `runTaskFlow` (task flow) use it. The project filter of the terminal view narrows the rows after the milestone was looked up in the whole workspace.
4. Statistics: the loader adds to each project what its milestones with links count, `computeWorkspaceStatistics` builds the rows from the tasks of those milestones and the common pace of their projects.
5. Project names for milestones in plain text, terminal UI and browser, and the link of the row to the project that has the milestone.
6. Texts: help of task list and task flow, workspace guide, CLI-INSTRUCTIONS.md.
7. Tests over the nested workspace fixture, compare with the merged build, full suite, codehygiene, own review.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
The rules:
- `countedMilestones` in src/core/milestone-links.ts is the one answer to which milestones a milestone counts. The milestone list, the `-m` filter and the statistics use it.
- src/core/workspace-milestone-filter.ts is the `-m` filter of task list and task flow. When no project has the milestone, every project uses its own closest title, as before.
- The statistics loader follows the links once and gives them to the calculation as `milestoneTaskSources` of the workspace. The input of a single project does not know about links.
- `milestoneLinkKey` is in src/core/milestone-lifecycle.ts, because the statistics are also part of the web app, and src/core/milestone-links.ts reads files.
- The terminal view looks the milestone up in the whole workspace and then shows the rows of the chosen project.
- A second project with the same name as another one cannot be read from the workspace root. `task list -m` leaves its tasks out, while `milestone list` and the statistics count them.
- A milestone of a parent project that has only milestones and no other records now also has a row in the statistics. Before, it was missing.

Verified: tests over the nested workspace fail with the code of main and pass now. The full suite passes. 47 reads were compared with the build before the review changes in 8 folders, among them three levels with a missing folder, a deleted and an archived linked milestone, and a project that is reached through a symlink: no difference. Before that, 29 reads were compared with the build without this task in a workspace without links and in single projects: only the project names in statistics differ. Terminal UI, browser page and its links tried by hand.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
In a workspace, `task list -m` and `task flow -m` now also read the tasks of the milestones that are linked to a milestone they find, on every level. The closest title helps with typos only when no project has a milestone with exactly this ID or title.

In the statistics of a workspace, the row of a milestone counts the tasks of its linked milestones, each once, and its forecast uses the pace of the projects these tasks are in. Every milestone names its project in plain text, in the terminal UI and in the browser, and the browser link opens the tasks of that project. Single projects keep their results.
<!-- SECTION:FINAL_SUMMARY:END -->
