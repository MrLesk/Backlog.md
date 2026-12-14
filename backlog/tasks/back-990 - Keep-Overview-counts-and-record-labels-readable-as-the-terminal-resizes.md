---
id: BACK-990
title: Keep Overview counts and record labels readable as the terminal resizes
status: Done
assignee:
  - '@codex'
created_date: '2026-12-14T01:48:41Z'
updated_date: '2026-12-14T01:55:17Z'
field_updated_at:
  status: '2026-12-14T01:55:17.279Z'
  content: '2026-12-14T01:55:17.279Z'
labels: []
dependencies: []
references:
  - terminal-widgets
  - src/ui/views/overview-view.ts
  - src/ui/superproject-overview-model.ts
modified_files:
  - src/test/tui-app-shell.test.ts
  - src/ui/overview-row.ts
  - src/ui/superproject-overview-model.ts
  - src/ui/views/overview-view.ts
type: bug
ordinal: 569000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
At 80 columns Backlog’s own Overview ends at the word Waiting. The number and the draft count are missing. At 132 columns some rows end in part of a word such as (dr. Orbit’s waiting list cuts off the project names on repeated decision-1 and DRAFT-1 records.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Show all Project Pulse totals on the standard 80-column terminal and retain the progress bar where it fits.
- [x] #2 Fit terminal Overview rows to their pane. Mark shortened titles, retain the record ID and give the project or record type room. Leave the full content in the preview and plain output.
- [x] #3 Keep selection and navigation stable across resizes. Verify both project and workspace screens with the built binary, plus types, style and interactive checks.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Capture both Overviews at 80 columns and check wider and narrower displays. Reproduce clipping through the terminal shell.
2. Fit rows from the full labels when laying them out. Keep identity independent of available width. Use the existing terminal width helpers and preserve the detail panel and plain output.
3. Refresh the summary and displayed labels on resize without reading the files again. Verify mouse and keyboard interaction, nested projects, and the compiled terminal.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Reproduced missing counts and owners before the fix. In a built terminal on Backlog checked a full Project Pulse at 80 columns, widened to 132 with DRAFT-6 selected and opened that draft. Checked Orbit at 64, 80 and 132 columns, including all 15 owner labels at 80 and names containing spaces. Compared redirected output for the full Orbit hierarchy byte for byte. 40 focused and 11 interactive tests passed, including the initially failing regressions. Bun type checking, tsc, Biome, the binary build and Code Hygiene all passed.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Overview now measures terminal columns, reserves space for the project, status and totals, and shortens the title where necessary. Resizing reuses the loaded records and keeps the selected item. Narrow layouts still show full names and titles in the preview.
<!-- SECTION:FINAL_SUMMARY:END -->
