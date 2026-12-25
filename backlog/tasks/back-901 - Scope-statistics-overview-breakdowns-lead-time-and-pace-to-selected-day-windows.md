---
id: BACK-901
title: >-
  Scope statistics overview, breakdowns, lead time, and pace to selected day
  windows
status: Done
assignee:
  - '@antigravity'
created_date: '2026-12-08T21:44:43Z'
updated_date: '2026-12-08T21:56:25Z'
labels: []
dependencies: []
modified_files:
  - src/core/statistics.ts
  - src/core/statistics-loader.ts
  - src/commands/statistics.ts
  - src/cli.ts
  - src/formatters/statistics-plain-text.ts
  - src/server/project.ts
  - src/server/index.ts
  - src/web/lib/api.ts
  - src/web/components/charts/ActivityHeatmap.tsx
  - src/web/components/Statistics.tsx
  - src/ui/statistics-tui.ts
  - src/test/statistics.test.ts
  - src/test/web-statistics-studio.test.tsx
  - src/test/tui-statistics.test.ts
  - src/test/cli-and-workspace-statistics.test.ts
  - src/test/server-statistics-endpoint.test.ts
priority: high
type: bug
ordinal: 481000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Selecting 14d, 30d, 90d, or All in the Web Statistics header left the top overview KPIs, weekly pace, lead time, and breakdowns unchanged because overview totals always used all-time corpus counts, weekly pace hardcoded 28 days, trend series clamped 14d and 30d to 12 weeks and capped All at 365 days, and lead time ignored the window.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Unbounded All (windowDays null) spans the full project/workspace history and is the default view, while finite windows (14, 30, 90) scope Total tasks, Completed, Remaining, Completion %, Weekly pace, trend series/sparkline resolution, Completed lead time, Status/Priority/Type/Assignee/Label/Hotspot breakdowns, Drafts, and Recent task lists to records active in the window
- [x] #2 Live actionable queue signals (In progress, Ready now, Blocked, Waiting on you, Unblockers, Active WIP age, Stalled/Overdue queues, Concurrent file collisions) remain live board truth across all windows
- [x] #3 Server endpoints (/api/statistics, /workspace/api/statistics, /projects/:id/api/statistics), ApiClient (live and static browserSnapshot), CLI (backlog statistics --days), Web Statistics Studio, and TUI support days=all and finite day windows
- [x] #4 Regression tests verify distinct overview KPIs, weekly pace, sparkline points, lead time, and breakdowns across All, 90d, 30d, and 14d while preserving live Blocked/Ready/Waiting counts
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Update src/core/statistics.ts and src/core/statistics-loader.ts so windowDays: number | null treats null as unbounded All-time history and finite positive windows (14, 30, 90) scope overview totals, completed/remaining counts, weekly pace, trend series resolution (daily buckets for <=21d, weekly buckets sized to window or full lifespan for All), completed lead time, breakdowns, drafts, hotspots, and recent lists while keeping live queue counts (In progress, Ready now, Blocked, Waiting, Unblockers, Active WIP age, Stalled/Overdue, Active collisions) accurate.
2. Update server routes, ApiClient, CLI parseStatisticsWindowDays/formatters, Web Statistics.tsx (defaulting to All with pending-load transition), and TUI statistics-tui.ts.
3. Add regression tests in statistics.test.ts, cli-and-workspace-statistics.test.ts, tui-statistics.test.ts, and web-statistics-studio.test.tsx and verify check:types, biome check, codehygiene, and tests.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Added parseStatisticsWindowParam in src/core/statistics.ts and updated computeProjectStatistics and computeWorkspaceStatistics so windowDays: null represents unbounded All-time history while finite day windows (14, 30, 90) scope overview totals, completed/open counts, completion %, weekly pace, trend bucket granularity (daily buckets for <=21d, weekly buckets sized to the window or full lifespan for All), completed lead time, distributions, drafts, hotspots, and recent lists, while keeping live actionable queue signals (In progress, Ready now, Blocked, Waiting on you, Unblockers, Active WIP age, Stalled/Overdue queues, Concurrent file collisions) accurate.
Updated server endpoints, ApiClient, CLI --days parsing and plain-text formatter, Web Statistics.tsx (defaulting to All with pending-fetch opacity feedback) and ActivityHeatmap.tsx (minimum 16-column coordinate width so short-window heatmaps keep crisp cell proportions), and TUI statistics-tui.ts.
Added multi-window regression tests across statistics.test.ts, web-statistics-studio.test.tsx, tui-statistics.test.ts, cli-and-workspace-statistics.test.ts, and server-statistics-endpoint.test.ts. Verified check:types (0 errors in 668 files), biome check, codehygiene, bun run build, and 29/29 passing tests across all 6 statistics suites.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Scoped Backlog.md 2.0 statistics overview totals, completion percentage, weekly pace, sparkline and trend bucket resolution, completed lead time, distributions, hotspots, drafts, and recent task lists to the selected day window (All, 90d, 30d, 14d) across core, server, API client, CLI, Web Studio, and TUI while preserving live actionable queue counts.
<!-- SECTION:FINAL_SUMMARY:END -->
