---
id: BACK-914
title: >-
  Bring Statistics 2.0 live actions, dual-axis flow, analytical upgrades, and
  cross-tab drill-downs into the 9-tab TUI
status: Done
assignee:
  - '@antigravity'
created_date: '2026-12-09T22:19:54Z'
updated_date: '2026-12-09T22:40:31Z'
labels: []
dependencies:
  - BACK-910
references:
  - src/ui/statistics-tui.ts
  - src/ui/statistics-tui-model.ts
  - src/ui/views/view-types.ts
  - src/ui/app-shell.ts
  - src/test/tui-statistics.test.ts
modified_files:
  - src/ui/statistics-tui-model.ts
  - src/ui/statistics-tui.ts
  - src/ui/views/view-types.ts
  - src/ui/app-shell.ts
  - src/test/statistics-tui-model.test.ts
  - src/test/tui-statistics.test.ts
priority: high
type: feature
ordinal: 494000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The 9-tab neo-neo-bblessed 2.0 TUI Statistics tab still shows the retired completion arc gauge, plots discrete Created/Completed counts on the same Y-axis as cumulative Open Scope, leaks internal rendering jargon like (Braille) in panel titles, and lacks the Statistics 2.0 analytical upgrades and cross-tab drill-downs added in BACK-909 and BACK-910. Bring full Statistics 2.0 feature parity and human-friendly copy into the TUI Statistics tab.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Pulse & Flow separates clickable live Now action cards (Waiting on You, Blocked, Execution Risk, Ready Now, plus auto-hidden Drafts to Triage when > 0) from Selected Period metrics, splits Created/Completed throughput and Open Scope inventory onto dedicated single-axis charts, and removes internal UI jargon such as (Braille)
- [x] #2 Sub-header provides clickable [14d] [30d] [90d] [All] window pills alongside keyboard/mouse sub-tab navigation without conflicting with 1-9 top-level shell tab shortcuts, and uses adaptive getTuiTheme() tokens across dark, light, ANSI, and NO_COLOR terminals
- [x] #3 Portfolio supports archetype filter pills, sort key cycling, archetypeReason readout, and [Enter] subproject/domain drill-down; Bottlenecks adds 3-way blocker summary, humanResponseTime, gatedMilestones, Lead Time vs Active WIP Age toggle, slice filters, and decision navigation; Delivery & Rigor adds Finished Core Loop audit + per-assignee rigor, milestone forecasts/risk badges, and Parents Ready to Close; Workload & Hotspots adds predictedCollisions and assignee drill-down
- [x] #4 Cross-tab TUI shell navigation supports jumping directly from Statistics items and pills into filtered Tasks (ready, needsFeedback, status, priority, milestone, search/assignee), Drafts, Decisions, Docs, Milestones, or workspace subprojects
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Expand pure Statistics TUI 2.0 domain/presentation helpers in src/ui/statistics-tui-model.ts: human-friendly panel titles (no Braille or internal rendering terms), live Now action card builders with auto-hidden Drafts to Triage, Portfolio archetype filter & sort helpers with archetypeReason, Bottlenecks 3-way blocker summary + humanResponseTime + slice filtering (All/Questions/Decisions/Blocked/Stale WIP/Overdue), Delivery Finished Core Loop audit + per-assignee rigor + milestone forecasts/risk + Parents Ready to Close, and Workload predictedCollisions + exact collisionPairs.
2. Extend ShellNavigateRequest and AppShell filter handoff in src/ui/views/view-types.ts and src/ui/app-shell.ts (coordinating cleanly with BACK-913) so Statistics items and pills jump directly into filtered Tasks (ready, needsFeedback, statusFilter, priorityFilter, milestoneFilter, labelFilter, searchQuery), Drafts, Decisions, Docs, Milestones, and workspace subprojects/domains.
3. Upgrade src/ui/statistics-tui.ts across all 5 sub-tabs and both wide and 80x24 compact layouts: clickable [14d] [30d] [90d] [All] window pills, adaptive getTuiTheme() palette colors, Live Now action strip + Selected Period header, split single-axis Throughput (Created vs Completed) and Open Scope charts, and full mouse + keyboard drill-downs.
4. Expand headless unit/TUI tests in src/test/statistics-tui-model.test.ts and src/test/tui-statistics.test.ts, then verify check:types, Biome, codehygiene, and build.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Added width-adaptive formatLiveNowPillLabels so all live Now action pills remain visible and clickable across 80x24, 120-col, 148-col, and ultra-wide terminals without right-edge clipping. Verified all 5 sub-tabs, adaptive themes, zero internal UI jargon, and end-to-end AppShell cross-tab drill-downs.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Upgraded the 9-tab neo-neo-bblessed 2.0 TUI Statistics view to full Statistics 2.0 parity with clean human-readable labels and zero leaked internal rendering terms. Pulse & Flow now separates clickable live Now action pills (Waiting on You, Blocked, Execution Risk, Ready Now, and auto-hidden Drafts to Triage) from Selected Period metrics and splits Created vs Completed throughput and Open Scope Inventory onto dedicated single-axis charts. Sub-header adds clickable [14d] [30d] [90d] [All] window pills and embedded non-conflicting sub-tab navigation across dark, light, ANSI, and NO_COLOR themes. Upgraded Portfolio (archetype filter pills, sort cycling, live archetypeReason readout, subproject/domain drill-down), Bottlenecks (3-way blocker summary, Question-to-Answer response time, gated milestones, Completed Lead Time vs Active In-Progress Age toggle, attention slice filters, decision navigation), Delivery & Rigor (Finished Core Loop audit with per-assignee rigor, milestone forecasts/risk, Parents Ready to Close, separated empty milestones, record jump pills), and Workload & Hotspots (predictedCollisions alongside active collisionPairs and assignee drill-down), wired end-to-end through ShellNavigateRequest and AppShell.
<!-- SECTION:FINAL_SUMMARY:END -->
