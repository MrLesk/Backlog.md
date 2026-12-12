---
id: BACK-951
title: Simplify task Flow recommendations, filters and workspace rows
status: Done
assignee:
  - '@codex'
created_date: '2026-12-12T22:26:08Z'
updated_date: '2026-12-12T22:34:26Z'
labels: []
dependencies: []
references:
  - src/core/task-flow.ts
  - src/web/components/TaskFlowView.tsx
  - src/web/components/SuperprojectTasksView.tsx
  - src/web/components/TaskToolbar.tsx
  - src/formatters/task-flow.ts
modified_files:
  - src/test/web-workspace-overview.test.tsx
  - src/test/web-tasks-page.test.tsx
  - src/test/cli-task-flow.test.ts
  - src/web/lib/flow-layout.ts
  - src/web/components/TaskFlowView.tsx
  - src/web/components/TaskToolbar.tsx
  - src/web/components/TaskFilterPanel.tsx
  - src/web/components/TasksPage.tsx
  - src/web/components/SuperprojectTasksView.tsx
  - src/core/task-flow.ts
  - src/formatters/task-flow.ts
  - src/cli.ts
  - README.md
  - src/web/lib/task-filters.ts
type: enhancement
ordinal: 531000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
People planning across projects need to see the sequence and understand which task to pick. Full charts for independent work, arbitrary recommendations and repeated totals distract from real blockers.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 All tasks Flow shows compact project-specific links for independent tasks. Connected work keeps its paths, outside blockers, task links and Show blocker. Unresolved work stays visible.
- [x] #2 Ready lives in filters in Flow and carries across layouts with its existing meaning. List and Board keep their Ready control.
- [x] #3 Only a sole or uniquely top-ranked ready task gets a recommendation. Ties on priority, immediate unlocks and downstream work keep stable ordering with no recommendation in any interface.
- [x] #4 Terminal and CLI omit the downstream total when all affected tasks are already named as immediate unlocks, and keep it when it adds information.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
- [x] #4 Verify the built playground, browser navigation and terminal against the supported examples.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Use the existing Flow layout to render independent workspace tasks as compact links under the owning project. Keep connected and unresolved tasks selectable, and test duplicate IDs, filtering and blocker navigation.
2. Put Ready in the Flow filter panel and use the same Filter control for the workspace. Preserve layout changes, active counts, project selection and search.
3. Recommend only a sole or unique top ready task across the CLI, browser and terminal. Show downstream totals only when they add information. Update help and examples.
4. Exercise focused CLI, terminal and browser tests and the built Orbit playground. Verify automation on main.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Confirmed that earlier builds selected the first tied task, did not provide separate direct links for all independent tasks and omitted Ready from Flow filter counts. The new tests cover ties, changes in chain length, project identity, unresolved blockers and layout changes.

Verified the built Orbit workspace at desktop and phone width. Opened root and child links, checked that two independent Storefront tasks count as ready, and followed STORE-4 to STORE-3 from a filtered result. Verified the CLI and terminal show the direct unlock once.

Type checks, Biome, the build, 56 CLI and terminal tests, 92 browser tests and 11 interactive terminal tests passed. No codehygiene findings on changed lines.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Flow uses compact linked rows for independent workspace tasks. Ready moved into Filter for Flow, alongside Waiting for you in the workspace. The shared ranking leaves tied leaders without a recommendation. Compact rows show a recommendation badge only when multiple ready tasks compete. CLI and terminal totals now appear only when additional work depends on a task.
<!-- SECTION:FINAL_SUMMARY:END -->
