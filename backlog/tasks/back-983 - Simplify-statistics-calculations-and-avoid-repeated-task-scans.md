---
id: BACK-983
title: Simplify statistics calculations and avoid repeated task scans
status: Done
assignee:
  - '@codex'
created_date: '2026-12-14T00:41:02Z'
updated_date: '2026-12-14T01:02:49Z'
field_updated_at:
  status: '2026-12-14T01:02:49.803Z'
  content: '2026-12-14T01:02:49.803Z'
labels: []
dependencies: []
references:
  - statistics
modified_files:
  - src/test/statistics.test.ts
  - src/core/statistics-model.ts
  - src/core/statistics-time.ts
  - src/core/statistics-tasks.ts
  - src/core/statistics-distributions.ts
  - src/core/statistics-rigor.ts
  - src/core/statistics.ts
type: chore
ordinal: 562000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Statistics in a published browser snapshot sends the same tasks back through dependency matching. Every match scans the board again. A local 2,489-task example took 1.72 seconds compared with 41 ms on the regular project path. Project and workspace calculations also mix live work, date windows, breakdowns and delivery in two functions of nearly 900 and 690 lines. It is difficult to trace which rules a change affects.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Use indexed task identity and milestone matching so a published site can open Statistics without a board scan for each task or milestone. Keep the existing identity, blocker and milestone rules.
- [x] #2 Keep the project and workspace calculations easy to trace from inputs to report sections, with one definition of common rules. Preserve live queues, windowed history, project ownership and the existing output format.
- [x] #3 Compare complete reports before and after the change on Backlog, Groma and nested Orbit data, including different date windows. Verify published statistics with archived dependencies, compare timings, and run the relevant CLI, server, web and TUI checks.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Capture statistics at a fixed time for each project, the Orbit tree and individual scopes. Measure published and ordinary calculations with the same task lists.
2. Share the existing task ID index with dependency matching and group milestone work once. Keep each project's task facts separate from aggregating report sections and from combining workspace results.
3. Compare full records and timings, check the published path and the existing statistics suites. Run type, style, interactive terminal and review checks.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Compared full serialized reports at a fixed time in six windows for Backlog, Groma, five Orbit scopes and three edge cases. All 60 matched. Both published sites matched in 12 additional cases, as did 320 generated projects and 320 workspaces. Median time for the 2,489-task, 250-milestone published calculation dropped from 1,720 ms to about 8 ms locally. Real exported reports for Backlog and Groma dropped from 11 to 1.3 ms and 30 to 3.1 ms. These are calculation times only.

Passed 53 focused tests, 3 browser tests, 11 interactive terminal tests, Bun type checks, tsc, Biome, the CLI build and code hygiene. Rechecked affected suites after both reviews. Consolidated the stalling threshold and waiting summaries. Removed a redundant workspace lookup by project ID. The earlier workspace pace calculation still gives an incorrect median and range when projects alternate completions. That correction is separate from this refactor.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Index task IDs and milestones once per project, share task facts across report sections and combine workspace reports by their owning nodes. Published reports now pass only the extra archived dependency statuses to the graph. The public format and results stayed identical across the comparisons.
<!-- SECTION:FINAL_SUMMARY:END -->
