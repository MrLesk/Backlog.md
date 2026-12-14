---
id: BACK-985
title: Keep workspace project health independent of the selected period
status: Done
assignee:
  - '@codex'
created_date: '2026-12-14T01:09:02Z'
updated_date: '2026-12-14T01:12:21Z'
field_updated_at:
  status: '2026-12-14T01:12:21.203Z'
  content: '2026-12-14T01:12:21.203Z'
labels: []
dependencies: []
references:
  - statistics
  - src/web/components/StatisticsSections.tsx
modified_files:
  - src/test/statistics.test.ts
  - src/core/statistics.ts
  - src/test/web-statistics-studio.test.tsx
  - src/web/components/StatisticsSections.tsx
type: bug
ordinal: 564000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
A workspace changes a finished project from Complete to Empty when its last completion falls outside the report period. A project with an older unresolved task identity can also lose that task in the workspace open history, even though its own report still shows one open task. These results conflict with the fixed health rules in BACK-909.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 A completed project stays Complete and a genuinely empty project stays Empty as the reporting period changes, including in parent groups. Keep historical totals and breakdowns scoped to the selected period.
- [x] #2 Use actual project task and open counts for workspace health and open history. An ambiguous open task stays open without counting as ready. Never double count active blocked tasks or failed mounts.
- [x] #3 Verify a workspace with mixed ages and task states across periods, including CLI, HTTP, browser and terminal reports.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Reproduce the 14-day change to Empty and compare open history against the single-project report. Extend the statistics tests with these cases and a truly empty project.
2. Keep the existing live totals alongside the private project report. Use them directly in workspace and parent health instead of guessing the count from ready, active, blocked and period totals.
3. Check changing periods across interfaces. Run focused tests, type, lint, hygiene and build checks. Compare reports to make sure period metrics stay unchanged.

4. Exercise a genuinely empty project in the browser. The empty state falls through to Healthy in the current label mapping. Reuse the translated No tasks label and keep the existing filters.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
The 14-day regression initially labelled a completed parent and child empty. An older disputed task disappeared from open history, leaving one open instead of two. A separate browser assertion showed Healthy for a project with no tasks. All three now pass. Compared 320 generated workspaces at different dates and windows. Current open totals, project health and friction scores agreed with the full report. Other than workspace health and open history, reports matched the previous build.

A three-project fixture kept three complete projects across All, 90d, 30d and 14d in HTTP and CLI reports. The corresponding selected task counts were 8, 8, 5 and 2. Confirmed the terminal and Chrome at 14 days, including the Complete filter. Added a fourth empty project and verified it shows No tasks in Chrome. Passed 36 focused tests and 3 browser tests, Bun and TypeScript checks, Biome, code hygiene and a CLI build.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Keep live totals in each private project report and use them for workspace health and open history. Remove the estimate from filtered totals and overlapping queues. Display No tasks for an empty project in the browser. Period summaries and the public report structure are unchanged.
<!-- SECTION:FINAL_SUMMARY:END -->
