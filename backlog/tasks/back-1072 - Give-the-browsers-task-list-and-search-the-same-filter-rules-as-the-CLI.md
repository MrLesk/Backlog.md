---
id: BACK-1072
title: Give the browser's task list and search the same filter rules as the CLI
status: Done
assignee:
  - '@codex'
created_date: '2026-12-16T02:28:28Z'
updated_date: '2026-12-16T08:03:09Z'
field_updated_at:
  status: '2026-12-16T08:03:09.836Z'
  assignee: '2026-12-16T07:52:42.920Z'
  content: '2026-12-16T08:03:09.836Z'
labels: []
dependencies:
  - BACK-1053
references:
  - src/server/project.ts
  - src/core/search-filters.ts
  - src/core/project-list-queries.ts
modified_files:
  - src/test/workspace-list.test.ts
  - src/test/server-search-endpoint.test.ts
  - src/utils/list-values.ts
  - src/utils/task-builders.ts
  - src/cli.ts
  - src/core/backlog.ts
  - src/commands/task-wizard.ts
  - src/utils/task-edit-builder.ts
  - src/core/search-filters.ts
  - src/core/project-list-queries.ts
  - src/server/project.ts
  - src/web/lib/api.ts
  - src/test/core-state-machines.test.ts
  - src/web/lib/task-filters.ts
  - src/test/web-tasks-page.test.tsx
type: bug
ordinal: 651000
workflow_history:
  - at: '2026-12-16T02:28:31Z'
    status: To Do
  - at: '2026-12-16T07:52:42Z'
    from: To Do
    status: In Progress
  - at: '2026-12-16T08:03:09Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3, 4], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The browser server checks task list filters (priority, exclude-status, parent) in its own code in src/server/project.ts (handleListTasks), with messages that differ from the CLI's. Search filters go through a second parser, normalizeSearchFilters in src/core/search-filters.ts, which also has its own messages and no 'all' label matching. BACK-1053 made the CLI's project and workspace-root lists share one query module, src/core/project-list-queries.ts. Project rule: the CLI, terminal UI and browser share core functions, and adapters only translate. Found in the review of BACK-1053.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The browser server's task list and search routes check and run their filters through src/core/project-list-queries.ts.
- [x] #2 A filter value the CLI refuses is refused by the browser server with the CLI's message.
- [x] #3 For one project, the same filters return the same tasks in the browser server as in the CLI, label matching included.
- [x] #4 No second parser for these filters remains.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Route browser filters through the CLI project queries with one priority. Verify workspace and project parity for each command in separate test cases after the combined 50-command test reached the 10s limit on Linux.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Verified all-label matching and refusal of repeated priorities after reproducing the mismatch in both endpoints. Shared config parsing covers live, CLI and published search. CLI and HTTP deliberately refuse an explicit blank parent. Addressed other blank options and preserved HTTP errors after Neon checks. Split the Linux timeout into all ten independent CLI cases with unchanged checks. Types, Biome, hygiene, 106 query checks, 83 browser and API checks and 85 final checks passed.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Verified all-label matching and refusal of repeated priorities after reproducing the mismatch in both endpoints. Shared config parsing covers live, CLI and published search. CLI and HTTP deliberately refuse an explicit blank parent. Addressed other blank options and preserved HTTP errors after Neon checks. Split the Linux timeout into all ten independent CLI cases with unchanged checks. Types, Biome, hygiene, 106 query checks, 83 browser and API checks and 85 final checks passed.
<!-- SECTION:FINAL_SUMMARY:END -->
