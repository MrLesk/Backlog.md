---
id: BACK-910
title: >-
  Redesign Web Statistics Studio around live actions vs period flow and unify
  interactive statistics TUI
status: Done
assignee:
  - '@antigravity'
created_date: '2026-12-09T20:51:12Z'
updated_date: '2026-12-09T21:55:56Z'
labels: []
dependencies:
  - BACK-909
modified_files:
  - src/ui/statistics-tui.ts
  - src/test/tui-statistics.test.ts
priority: high
type: feature
ordinal: 490000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Web Statistics currently places windowed totals next to live queue counts without separation, repeats completion percentage across four widgets, uses dual Y-axes on flow trends, leaves chart click-throughs unwired, and hides window-switch fetch errors, while backlog overview still runs legacy 1.x statistics TUI code. Redesign Web Statistics around a live Now action zone (with auto-hidden or collapsible Drafts) above Selected Period Flow with URL-synced click-through drill-downs, and unify backlog overview with the responsive 80x24 interactive Statistics TUI.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Web Statistics separates Now (live clickable cards for Needs You, Stuck, Risk, and Next, plus a Drafts to triage section hidden when empty and collapsible when non-empty) from Activity in Selected Period, removing the redundant hero completion ring and Done-dominated status donut
- [x] #2 TrendComboChart uses aligned single-axis panels for Created/Completed bars and Open Scope inventory, HistogramChart and StackedMatrixChart use true-zero proportional geometry, workspace Portfolio table is primary with open-tasks-only Treemap, failed window fetches display an error banner with Retry, and SVG charts support keyboard focus and tabular data fallback
- [x] #3 Web Statistics syncs window, tab, and cross-filter to URL query params and wires KPI cards, portfolio rows, and chart segments to filtered /tasks routes via React Router navigation
- [x] #4 backlog overview opens the unified 2.0 Statistics TUI (removing legacy 1.x getTaskStatistics and overview-tui), supporting 80x24 compact layout, [Enter] task inspection via viewTaskEnhanced, in-memory [W] window switching, dynamic window headings, and raw Doc/Decision counts
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Upgrade Web chart components (TrendComboChart aligned dual single-axis panels, HistogramChart and StackedMatrixChart true-zero proportional geometry, ActivityHeatmap decision counts and dynamic period heading, TreemapChart router navigation and open-tasks sizing, keyboard focus + tabular Show data toggle).
2. Redesign Statistics.tsx and StatisticsSections.tsx around Now (live clickable cards for Needs You, Stuck, Risk, and Next + auto-hidden/collapsible Drafts to Triage) above Activity in Selected Period, removing the redundant hero completion ring and Done-dominated status donut, adding visible window-fetch error banner with Retry, URL query-param sync (days, tab, filter), and React Router drill-downs to /tasks.
3. Coordinate with BACK-911 TUI refactor to verify unified overview/statistics TUI entry points, 80x24 compact layout, [Enter] task inspection, in-memory [W] window switching, dynamic window headings, and raw Doc/Decision counts.
4. Run check:types, Biome check, codehygiene, and Web DOM + TUI + unit statistics test suites, then commit and push.
<!-- SECTION:PLAN:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Redesigned Web Statistics Studio and upgraded the interactive Statistics TUI: separated live Now action cards (Waiting on you, Blocked, Execution risk, Ready now) and an auto-hidden/collapsible Drafts to triage section from Selected period metrics and charts, retiring the redundant hero completion ring and Done-dominated status donut; split TrendComboChart into aligned single-axis panels for Created/Completed bars and Open Scope inventory, enforced true-zero proportional geometry in HistogramChart and StackedMatrixChart, added decision counts to ActivityHeatmap, made the sortable Portfolio table primary with open-tasks-only React Router Treemap tiles, added visible error alerts with Retry on failed window switches, synced window/tab/cross-filter to URL query params with /tasks drill-downs, and added keyboard focus plus Show data tabular fallbacks; removed legacy getTaskStatistics, added cached in-memory [W] window switching in statistics-loader.ts and statistics-tui-model.ts, and upgraded statistics-tui.ts with 80x24 compact layout, [Enter] task inspection via viewTaskEnhanced, dynamic cadence headings, and raw Doc/Decision counts; verified with check:types, Biome, build, and 42 passing tests across 9 suites.
<!-- SECTION:FINAL_SUMMARY:END -->
