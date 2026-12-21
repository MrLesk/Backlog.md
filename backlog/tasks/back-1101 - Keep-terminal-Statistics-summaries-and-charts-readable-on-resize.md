---
id: BACK-1101
title: Keep terminal Statistics summaries and charts readable on resize
status: Done
assignee:
  - '@codex'
created_date: '2026-12-21T19:42:19Z'
updated_date: '2026-12-21T19:46:03Z'
field_updated_at:
  status: '2026-12-21T19:46:03.387Z'
  content: '2026-12-21T19:46:03.387Z'
labels: []
dependencies: []
references:
  - src/ui/statistics-tui.ts
modified_files:
  - src/test/tui-statistics.test.ts
  - src/ui/statistics-tui.ts
type: bug
ordinal: 679000
workflow_history:
  - at: '2026-12-21T19:42:21Z'
    status: To Do
  - at: '2026-12-21T19:42:37Z'
    from: To Do
    status: In Progress
  - at: '2026-12-21T19:46:00Z'
    checked: {ac: [1, 2, 3], dod: [1, 2, 3, 4]}
  - at: '2026-12-21T19:46:03Z'
    from: In Progress
    status: Done
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
In tab 8, the Pulse & Flow summary wraps out of its panel, shorter windows lose activity days and the footer offers unavailable actions. Check the actual terminal layout separately from any change in character widths during screen capture.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The period summary and activity days fit the visible panels at intermediate terminal sizes without breaking the compact layout.
- [x] #2 The wide layout keeps aligned chart columns, labels and totals at 158×38 and after resizing.
- [x] #3 Pulse shows only available keyboard actions and window switching and sub-tab navigation still work.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
- [x] #4 Check tab 8 interactively in narrow and wide terminals and add regression coverage.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Compare tab 8 in a real terminal with the captured rows and test window and sub-tab controls.
2. Cover the missing summary, weekdays, chart alignment and unavailable keys using the rendered screen cells.
3. Fit the summary to its inner width, allocate whole rows to charts and show grid shortcuts only where they work. Keep the existing compact mode and chart data.
4. Check types, lint, focused tests and interactive behavior at multiple sizes, then review and open a draft PR.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Before the fix, the 96×28 tab showed Monday through Friday only. With four-digit counts, the flow value wrapped and pushed lead time and active age out of view. At 158×38, the chart rows ended at column 157, while the summary reached 158. The much larger sideways shifts in the image were absent from the saved terminal cells and the live terminal.

After the fix, a tmux session with a copy of the project data showed the summary, period totals and available keys at 80×24, 96×28, 100×29, 120×32, 158×38 and 200×50. Every two-column size displayed all seven days and used the full row. Checked W through all periods and Right through all project sub-tabs. The new screen checks failed before the fix and passed afterward.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Pulse uses the short summary when the full lines would wrap. Charts share the available rows and columns, reserving space for every weekday. Open and Scroll hints stay on the tabs with grids. Verified with 50 focused tests, 12 interactive tests, live resizing, bun run check:types, bun run check and Code Hygiene.
<!-- SECTION:FINAL_SUMMARY:END -->
