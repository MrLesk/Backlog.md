---
id: BACK-981
title: Keep portfolio health filters and project counts in sync
status: Done
assignee:
  - '@codex'
created_date: '2026-12-14T00:09:49Z'
updated_date: '2026-12-14T00:16:41Z'
field_updated_at:
  status: '2026-12-14T00:16:41.700Z'
  content: '2026-12-14T00:16:41.700Z'
labels: []
dependencies: []
references:
  - statistics
  - src/web/components/StatisticsSections.tsx
  - src/ui/statistics-tui-model.ts
modified_files:
  - src/test/web-statistics-studio.test.tsx
  - src/core/statistics-portfolio.ts
  - src/ui/statistics-tui-model.ts
  - src/ui/statistics-tui.ts
  - src/test/statistics-tui-model.test.ts
  - src/web/components/StatisticsSections.tsx
type: bug
ordinal: 560000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Orbit Cloud reports three healthy projects. The browser and terminal also return the Orbit Platform parent row for that filter, even though the count includes only its leaf projects. The browser chart still lists the unrelated projects. At phone widths the sort controls can run out of space.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 A selected health filter returns exactly the projects counted for that state in the browser and the terminal. All keeps the complete hierarchy and the existing sort options.
- [x] #2 The open task chart follows the same selection as the project rows. The sorting and filter controls stay reachable in narrow windows.
- [x] #3 Verify a nested project with a matching parent state, zero open tasks, and returning to All. Check the browser and terminal with Orbit.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Compare Orbit's reported health counts and the rows the browser and terminal return. Inspect existing workspace statistics and chart coverage.
2. Share the portfolio selection and ordering rules between interfaces. Keep parent groups in All. Use the filtered projects for the chart and wrap the sort controls.
3. Exercise nested rows and an empty category in tests, then verify Orbit in Chrome and the terminal. Run type, style, test and review checks.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Reproduced on Orbit Cloud in Chrome and the terminal. Healthy 3 included a fourth row for Orbit Platform, and selecting Starved 2 left all five projects in the chart. The nested completion test also failed before the fix. In both interfaces Healthy now lists three projects and Starved lists two. All restores the five projects and two parent rows. Chrome showed two links in the filtered chart, and all sort controls fit at 320 and 390 px.
The 32 statistics checks, three browser tests, 11 interactive terminal checks, types, Biome and build passed. Code Hygiene reported no issues on the changed lines.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
The terminal and browser share the rules for counting, filtering and ordering portfolio rows. Health filters match the reported totals, the chart follows the selection, and the sort controls wrap in narrow windows.
<!-- SECTION:FINAL_SUMMARY:END -->
