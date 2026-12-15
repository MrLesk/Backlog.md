---
id: BACK-1035
title: >-
  Draw status bars on one scale and key the Throughput chart with the period
  totals
status: To Do
assignee: []
created_date: '2026-12-15T22:23:21Z'
labels: []
dependencies: []
references:
  - src/ui/statistics-tui.ts
type: bug
ordinal: 614000
workflow_history:
  - at: '2026-12-15T22:23:22Z'
    status: To Do
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
In terminal Statistics, Workflow Status Breakdown draws 3, 1 and 1 tasks as equal full-width bars, so the chart says nothing about the mix. The Throughput legend shows the current week's values, often (0), right under Window Flow +5 / -1. Anyone reading the Pulse tab gets two charts that contradict the numbers beside them.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Status bars share one scale: a status with more tasks has a longer bar and a status with none shows no bar.
- [ ] #2 The Throughput chart's key shows the selected period's created and completed totals, the same figures as the Flow line above it.
- [ ] #3 The wide layout and the compact 80x24 layout both show the corrected key.
- [ ] #4 Key colours match the chart lines.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 bun run check:types passes when TypeScript touched
- [ ] #2 bun run check . passes when formatting/linting touched
- [ ] #3 bun test (or scoped test) passes
<!-- DOD:END -->
