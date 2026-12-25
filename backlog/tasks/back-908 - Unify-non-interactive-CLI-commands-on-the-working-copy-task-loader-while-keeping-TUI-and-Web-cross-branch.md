---
id: BACK-908
title: >-
  Unify non-interactive CLI commands on the working-copy task loader while
  keeping TUI and Web cross-branch
status: Done
assignee:
  - '@antigravity'
created_date: '2026-12-09T20:51:09Z'
updated_date: '2026-12-09T21:14:22Z'
labels: []
dependencies:
  - BACK-907
references:
  - src/core/backlog.ts
  - src/core/statistics-loader.ts
  - src/commands/statistics.ts
  - src/server/project.ts
  - src/cli.ts
modified_files:
  - src/core/backlog.ts
  - src/core/statistics-loader.ts
  - src/commands/statistics.ts
  - src/server/project.ts
  - src/cli.ts
  - src/test/local-task-command-performance.test.ts
  - src/test/cli-and-workspace-statistics.test.ts
priority: high
type: enhancement
ordinal: 488000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Non-interactive CLI commands are inconsistent today: task list, task view, and workspace queries read the working copy only, whereas statistics --plain/--json, search --plain/--json, and board export trigger cross-branch Git scans (and search spins up ContentStore file watchers while statistics drops contestedIds). Centralize all non-interactive CLI commands on one shared working-copy task corpus loader while keeping interactive TUI views and Web server statistics cross-branch with contestedIds and branch provenance preserved.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 All non-interactive CLI task reads (task, milestone, search --plain/--json, board export, statistics --plain/--json, and workspace queries) share one working-copy task corpus loader without starting file watchers or cross-branch Git scans
- [x] #2 Interactive TUI views (board, task list TUI, search TUI, statistics/overview TUI) and Web server /api/statistics load cross-branch tasks through one shared helper that preserves contestedIds and branch provenance
- [x] #3 Server handleGetStatistics reuses the shared statistics input builder instead of duplicating task/config normalization
- [x] #4 Tests prove CLI statistics, search, board export, and task list agree on working-copy scope while TUI and Web statistics include cross-branch tasks and contestedIds
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Add canonical working-copy read helpers on Core (queryWorkingCopyTasks, loadWorkingCopyTaskById, searchWorkingCopyRecords) and return ambiguousIds (contestedIds) from loadAllTasksForStatistics.
2. Update readProjectStatisticsInput in src/core/statistics-loader.ts to accept an optional preloaded TaskCorpusSnapshot (for Web server handleGetStatistics) and preserve ambiguousIds in both cross-branch and working-copy paths, deduplicating handleGetStatistics in src/server/project.ts.
3. Route CLI non-interactive commands (statistics --plain/--json, search --plain/--json, board export, and task/milestone handlers) through the shared working-copy Core loader while keeping interactive TUI statistics and Web /api/statistics cross-branch.
4. Extend local-task-command-performance.test.ts, cli-and-workspace-statistics.test.ts, and server-statistics-endpoint.test.ts to verify working-copy isolation on CLI and cross-branch + contestedIds preservation on TUI/Web.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Verified 0 Biome issues, 0 type errors across all 7 touched files, and 23/23 passing tests across local-task-command-performance, cli-and-workspace-statistics, server-statistics-endpoint, and cli-search-command suites.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Unified all non-interactive CLI commands (task, milestone, search --plain/--json, board export, statistics --plain/--json, and workspace reads) on Core canonical working-copy task loaders (queryWorkingCopyTasks, loadWorkingCopyTaskById, searchWorkingCopyRecords, loadWorkingCopyTaskIndex) without starting ContentStore watchers or cross-branch Git scans; kept interactive TUI views and Web /api/statistics cross-branch while preserving contestedIds (ambiguousIds) in loadAllTasksForStatistics and readProjectStatisticsInput; and deduplicated ServerProject.handleGetStatistics onto loadSingleProjectStatistics.
<!-- SECTION:FINAL_SUMMARY:END -->
