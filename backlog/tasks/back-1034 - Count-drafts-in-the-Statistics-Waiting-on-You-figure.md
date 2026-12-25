---
id: BACK-1034
title: Count drafts in the Statistics Waiting on You figure
status: Done
assignee:
  - '@codex'
created_date: '2026-12-15T22:23:19Z'
updated_date: '2026-12-16T07:50:29Z'
field_updated_at:
  status: '2026-12-16T07:50:29.696Z'
  assignee: '2026-12-16T07:48:22.256Z'
  content: '2026-12-16T07:50:29.696Z'
labels: []
dependencies:
  - BACK-1033
references:
  - src/core/statistics.ts
  - src/ui/statistics-tui-model.ts
modified_files:
  - src/test/statistics.test.ts
  - src/test/statistics-tui-model.test.ts
  - src/core/statistics.ts
  - src/ui/statistics-tui-model.ts
  - src/web/components/Statistics.tsx
  - src/test/web-statistics-studio.test.tsx
type: bug
ordinal: 613000
workflow_history:
  - at: '2026-12-15T22:23:21Z'
    status: To Do
  - at: '2026-12-16T07:48:22Z'
    from: To Do
    status: In Progress
  - at: '2026-12-16T07:50:29Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3, 4, 5], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Statistics shows Waiting on You 10 at the Orbit root while the Overview shows 16 for the same items, because Statistics leaves drafts out and shows them only in a separate Drafts to Triage queue. The two labels read as the same thing on the same tab bar. With one Overview count in core, Statistics should show that same count and keep Drafts to Triage as its breakdown.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The Statistics Waiting on You figure in the terminal and the browser equals the Overview's Waiting for you count for the same project or workspace.
- [x] #2 Its detail line names the questions, decisions and drafts it counts.
- [x] #3 `backlog statistics --plain` and `--json` report the same total for waiting work.
- [x] #4 Portfolio waiting values and the waiting sort count each project's drafts.
- [x] #5 The Drafts to Triage list still shows the drafts with their ages.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Use the Overview rule in the statistics snapshot. Check project and workspace totals and expose all three counts in both detail lines.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
The statistics snapshots now use the same draft-inclusive total as Overview. Verified project and workspace aggregates, windowed totals, both CLI formats and detail lines including French. Types, Biome, 115 focused tests and hygiene passed.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
The statistics snapshots now use the same draft-inclusive total as Overview. Verified project and workspace aggregates, windowed totals, both CLI formats and detail lines including French. Types, Biome, 115 focused tests and hygiene passed.
<!-- SECTION:FINAL_SUMMARY:END -->
