---
id: BACK-1030
title: Show tasks owned by the workspace or a parent project in the open tasks chart
status: Done
assignee:
  - '@claude'
created_date: '2026-12-15T22:23:12Z'
updated_date: '2026-12-16T02:35:42Z'
field_updated_at:
  status: '2026-12-16T02:14:18.349Z'
  assignee: '2026-12-16T02:08:58.295Z'
  content: '2026-12-16T02:35:42.730Z'
labels: []
dependencies: []
references:
  - src/core/statistics.ts
  - src/core/statistics-model.ts
modified_files:
  - src/test/statistics.test.ts
  - src/test/web-statistics-studio.test.tsx
  - src/core/statistics-model.ts
  - src/core/statistics.ts
  - src/core/statistics-portfolio.ts
  - src/web/components/StatisticsSections.tsx
  - src/formatters/json-output.ts
type: bug
ordinal: 609000
workflow_history:
  - at: '2026-12-15T22:23:14Z'
    status: To Do
  - at: '2026-12-16T02:08:58Z'
    from: To Do
    status: In Progress
  - at: '2026-12-16T02:14:16Z'
    checked: {ac: [1, 2, 3, 4, 5, 6], dod: [1, 2, 3]}
  - at: '2026-12-16T02:14:18Z'
    from: In Progress
    status: Done
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
In workspace Statistics, the chart 'Open tasks by project' draws only projects without children. Tasks owned by the workspace root or by a parent project such as commerce appear in no tile, so in the playground the tiles add up to 10 while the header says 13 open. Someone judging where open work sits gets a wrong picture. Core already knows each project that owns tasks.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 In workspace Statistics, the tiles of 'Open tasks by project' add up to the open task count in the header.
- [x] #2 The workspace's own open tasks and each parent project's own open tasks have a tile named after that project.
- [x] #3 In Statistics scoped to a parent project, the parent's own open tasks have a tile and the tiles add up to that view's open count.
- [x] #4 No open task is counted in two tiles, and tiles of projects without children are unchanged.
- [x] #5 The portfolio rows and filters are unchanged.
- [x] #6 backlog statistics --json carries the per-project own open counts the chart draws.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Core (src/core/statistics.ts, src/core/statistics-model.ts): collectWorkspaceReports already holds each project that owns tasks in the view once (the workspace root, a parent with its own records, the scope parent, each project without children), and the header sums exactly that list. Keep that list as named task owners (id, name, lineage, report) so the header totals and the chart come from the same list.
2. Add portfolio.openTasksByProject to the snapshot: one entry per task owner with open tasks, holding only its own tasks: id, name, lineage, open, ready, completed, total, completion percentage and health. Health uses the same rule and inputs as a portfolio row, through one shared helper, so the tiles of projects without children stay exactly as they are. The entries add up to summary.openTasks. Names follow the rest of workspace Statistics: the root is named after the workspace (scope name), other projects by their name, with the lineage label the rows use. Portfolio rows and filter counts are not changed.
3. src/core/statistics-portfolio.ts: one shared function picks the chart's tiles for the selected health filter, so the chart keeps following the rows (BACK-981): All shows every entry; a health filter shows the entries of the projects the rows list.
4. Browser (src/web/components/StatisticsSections.tsx): PortfolioTreemap only displays that list. The root's tile links to the root's own Statistics page (/projects/@root/statistics); other tiles keep their links.
5. backlog statistics --json carries the new list through the snapshot.
6. Tests: core test with a root task, a parent's own task and nested projects, unscoped and scoped to the parent: the entries add up to the open count, each task once, leaf entries match their rows. Web test: the tiles add up to the open count, the root and parent tiles are named after their projects, the root tile links to its own Statistics. Show them failing first.
7. Types, Biome, focused statistics tests (no full suite), codehygiene, browser check on a throwaway playground copy.
<!-- SECTION:PLAN:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
The chart 'Open tasks by project' in workspace Statistics now has a tile for the workspace's own open tasks and for each parent project's own open tasks, so its tiles add up to the view's open count. Before, it drew only projects without children: in the playground the tiles added up to 10 while the header said 13 (13 against 6 scoped to commerce, which has 7).

Core computes the chart's data once. collectWorkspaceReports already held each project that owns tasks in the view (the workspace root, a parent with its own records, the scoped parent, each project without children), and the header totals sum exactly those reports. It now returns that list once, as task owners; the header maps the owners to their reports. The snapshot carries portfolio.openTasksByProject: one entry per owner with open tasks, holding only its own tasks (id, name, lineage, openTasks, stages.ready, completedTasks, totalTasks, completionPercentage, archetype). stages.ready is the ready count of the reporting period, under the name the Portfolio rows give it; summary.readyCount is the live count and can differ. Health uses the same rule and inputs as a portfolio row through one helper, reportsHealth, so the tiles of projects without children are exactly as before. The root is named after the workspace, as the rest of workspace Statistics names its records; other projects keep their names and lineage labels. backlog statistics --json carries the new list; --max-count and --skip slice the rows but not openTasksByProject, whose entries must keep adding up to the open count.

The shared portfolioOpenTaskTiles in src/core/statistics-portfolio.ts picks the tiles for the selected health filter, so the chart still follows the rows (BACK-981): All shows every entry, a health filter shows the projects the rows list. The browser only displays that list. The root's tile opens the root's own Statistics (/projects/@root/statistics); the link helper no longer sends the id "." to the workspace page, which no row used. A parent's tile opens its subtree Statistics, as no own-only Statistics page exists for a parent.

Unchanged: portfolio rows, filter counts and the rest of the snapshot (compared the playground JSON before and after; only clock-dependent ages moved). The terminal has no such chart. The plain report's portfolio rows still leave out the workspace's own tasks; that list was not in scope.

Tests: statistics.test.ts checks the entries unscoped and scoped to a parent (each open task once, sum equals the open count, the leaf entry equals its row). web-statistics-studio.test.tsx renders the Portfolio tab and reads each tile's label for its lineage and open count, checks its link, and that the tiles add up to the open count. Both failed before the change. Browser check on a playground copy: 8 tiles adding up to 13, commerce view 3 tiles adding up to 7, Starved shows the same two projects as the rows, the root tile opens the root's Statistics, phone width readable.
<!-- SECTION:FINAL_SUMMARY:END -->
