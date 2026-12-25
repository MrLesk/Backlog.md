---
id: BACK-984
title: Calculate workspace pace from weekly completion totals
status: Done
assignee:
  - '@codex'
created_date: '2026-12-14T01:03:23Z'
updated_date: '2026-12-14T01:07:56Z'
field_updated_at:
  status: '2026-12-14T01:07:56.015Z'
  content: '2026-12-14T01:07:56.015Z'
labels: []
dependencies: []
references:
  - statistics
modified_files:
  - src/test/statistics.test.ts
  - src/core/statistics-time.ts
  - src/core/statistics.ts
type: bug
ordinal: 563000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
A team checking workspace Statistics can see one completion in every week but a median of zero and a range from zero to three. Adding each project's own median and extremes loses the week when the work happened. The error appears in the shared report used by the CLI, browser and terminal.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Sum completions for the same week across contributing projects before finding the workspace median, minimum and maximum. Align a younger project with the current week.
- [x] #2 Keep the trailing pace independent of the selected reporting window. Preserve the existing project results, workspace totals and averages, and public report format.
- [x] #3 Verify the error before the fix and the result afterwards with a workspace where different projects complete work in different weeks. Check short and long windows and the consumers of Statistics.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Add a regression for rotating completions across projects, including a newer project and a short report window. Confirm the current workspace result is wrong.
2. Keep the existing project counts for each of the last eight weeks available while merging workspace reports. Calculate the summary from the combined weeks and keep those internal counts out of the public output.
3. Compare complete reports with the previous implementation. Run the statistics CLI, HTTP, browser and terminal checks, types, style and hygiene.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Before the fix, the regression failed with a median of 0 and a range from 0 to 3. It passes with a median of 1 and a range from 1 to 1. In a separate three-project workspace, the CLI, terminal, browser in Chrome and HTTP response agree. The HTTP response matched across All, 14d, 30d and 90d. The short report still shows two completions in its selected period.

Compared 320 project and 320 workspace reports against the previous build. All fields outside the three workspace pace statistics matched, including forecasts, averages, totals and the public structure. Passed 34 focused tests and 3 browser tests, Bun and TypeScript checks, Biome, code hygiene and the CLI build.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Workspace statistics now align up to eight weeks of project completions with the current week and sum each week before computing the median and range. The private counts stay separate from the public series, which can show days or cover a shorter reporting window.
<!-- SECTION:FINAL_SUMMARY:END -->
