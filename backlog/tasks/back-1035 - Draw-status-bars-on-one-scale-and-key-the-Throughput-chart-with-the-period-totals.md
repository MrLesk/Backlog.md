---
id: BACK-1035
title: >-
  Draw status bars on one scale and key the Throughput chart with the period
  totals
status: Done
assignee:
  - '@claude'
created_date: '2026-12-15T22:23:21Z'
updated_date: '2026-12-16T01:13:27Z'
field_updated_at:
  status: '2026-12-16T00:57:01.158Z'
  assignee: '2026-12-16T00:48:38.791Z'
  content: '2026-12-16T01:13:27.412Z'
labels: []
dependencies: []
references:
  - src/ui/statistics-tui.ts
modified_files:
  - src/test/tui-statistics.test.ts
  - src/ui/statistics-tui.ts
type: bug
ordinal: 614000
workflow_history:
  - at: '2026-12-15T22:23:22Z'
    status: To Do
  - at: '2026-12-16T00:48:38Z'
    from: To Do
    status: In Progress
  - at: '2026-12-16T00:57:01Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3, 4], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
In terminal Statistics, Workflow Status Breakdown draws 3, 1 and 1 tasks as equal full-width bars, so the chart says nothing about the mix. The Throughput legend shows the current week's values, often (0), right under Window Flow +5 / -1. Anyone reading the Pulse tab gets two charts that contradict the numbers beside them.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Status bars share one scale: a status with more tasks has a longer bar and a status with none shows no bar.
- [x] #2 The Throughput chart's key shows the selected period's created and completed totals, the same figures as the Flow line above it.
- [x] #3 The wide layout and the compact 80x24 layout both show the corrected key.
- [x] #4 Key colours match the chart lines.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Data already comes from core and the terminal only draws it: status counts (statusCounts) and the period totals (trends.createdInWindow, trends.completedInWindow, the figures of the Flow line and of the browser Throughput badge). The shared scale is a drawing rule of the bar chart (bar length = count / largest count), the same rule the browser StackedMatrixChart uses, so nothing new goes into core.
2. src/ui/statistics-tui.ts, Pulse tab, wide layout: draw Workflow Status Breakdown with barchart (one scale for all rows, the largest count fills the track, zero shows an empty track) instead of one single-segment stackedbar row per status, keeping the status colours and exact counts.
3. Throughput panel: one helper used by the wide and the compact layout. It draws the bordered panel, a key row built from the same list that defines each line (label, colour, weekly data, period total), and the line chart below it with the library legend off (the library legend prints each line's last bucket, usually this week's 0). Key colours come from the same entries as the line colours.
4. Regression test in src/test/tui-statistics.test.ts on rendered screen cells: 3/1/0/1 statuses give a To Do bar longer than In Progress, no bar for the empty status; the key shows the period totals at 148x40 and at 80x24. Show it failing before the change.
5. Browser unchanged. Run types, Biome, focused tests, full suite, codehygiene.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Both figures already come from core and the terminal only draws them. The status counts are statusCounts. The period totals are trends.createdInWindow and trends.completedInWindow, the same figures as the Flow line and the browser Throughput badge. The shared scale is the bar chart's own rule: bar length = count / largest count. The browser StackedMatrixChart uses the same rule. Nothing new went into core, and the browser is unchanged.
Workflow Status Breakdown now uses barchart instead of one single-segment stackedbar row per status, which filled every non-empty row. Status colours and exact counts are kept. An empty status shows only the grey track.
Throughput: drawThroughputPanel (src/ui/statistics-tui.ts) draws the panel in both layouts. Inside the bordered panel are a one-row key and the line chart, with the library legend off. One list of entries (label, colour, bucket data, period total) feeds both the key swatches and the chart lines, so their colours cannot drift apart. The key follows the Flow line's order (+created / -completed) and ends with the period label of the Selected Period box, as the browser badge does: "━ Created 5   ━ Completed 1   (All)". It fits at 80 columns.
Priority by Stage is not on the shared scale and carries a one-line comment saying why. The stackedbar of neo-neo-bblessed scales each row to its own sum and has no shared-scale option. Padding every row with a track segment up to the largest sum was tried in a scratch render: the library legend then lists the padding as "■ : 7", the padding draws the same solid block as the data instead of the status bars' "░" track, and in NO_COLOR mode every segment colour is default, so padded rows look full width again. Doing it needs a library option.
Checked headless at 148x40, 96x28 and 80x24: the layout is unchanged apart from the key and the bars. In dark, light and ansi modes the key swatches have the same screen style ids as their chart lines; NO_COLOR draws both plain.
Rebased onto origin/main 14a9e667 (BACK-1012, BACK-1043 and earlier); none of them touch these files.
Verification: the regression test "draws status bars on one scale and keys Throughput with the period totals in both layouts" failed before the change (To Do and In Progress bars both 46 cells) and passes after; it now also checks the key's order and period label at 148x40 and 80x24. bun run check:types and bun run check . pass. Focused tests (tui-statistics, statistics-tui-model): 12 pass. Full bun run test in the first round (base 0aaff31f): 1939 pass, 13 skip, 3 fail, the known environment-only failures in scripts/update-nix.test.cjs.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Terminal Statistics, Pulse tab: Workflow Status Breakdown now draws every status on one scale, so a status with more tasks has a longer bar and an empty status shows only the track (previously 3, 1 and 1 were three equal full-width bars). The Throughput chart's key shows the selected period's created and completed totals in the Flow line's order, followed by the period label ("━ Created 5   ━ Completed 1   (All)"), instead of the library legend's newest-bucket values (often 0). One helper draws the Throughput panel for the wide and the compact layout, and the key colours come from the same entries as the chart lines. Data comes from core unchanged; the browser is unchanged. Not changed: Priority by Stage still scales each row on its own, because the stackedbar of neo-neo-bblessed has no shared scale; a comment on the panel says so.
<!-- SECTION:FINAL_SUMMARY:END -->
