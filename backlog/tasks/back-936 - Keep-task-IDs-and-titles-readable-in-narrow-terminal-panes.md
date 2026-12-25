---
id: BACK-936
title: Keep task IDs and titles readable in narrow terminal panes
status: Done
assignee:
  - '@codex'
created_date: '2026-12-12T01:07:07Z'
updated_date: '2026-12-12T01:11:35Z'
labels: []
dependencies: []
references:
  - src/ui/board.ts
  - src/ui/task-viewer-with-search.ts
  - src/ui/task-row.ts
modified_files:
  - src/test/tui-app-shell.test.ts
  - src/ui/task-row.ts
  - src/ui/task-row-prefix.ts
  - src/ui/acceptance-criteria-progress.ts
  - src/ui/board.ts
  - src/ui/task-viewer-with-search.ts
  - src/ui/components/action-bar.ts
type: bug
ordinal: 516000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
At 80 columns, the task list clips a child ID and hides every title. On the board a type or date can take the entire space after the ID. The details action strip also shows a partial action. This makes it hard to select the right task and read linked work.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 In the 80-column task list and three-column board, a typed task with a due date or subtask ID shows its complete ID and a recognizable start of the title. The task detail strip stops before a partial action.
- [x] #2 Wide views retain aligned progress and status, type and date, selection and keyboard actions. Check real terminal resizing and the interactive suite.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Reproduce the narrow display in the shell harness and compiled CLI using typed records with progress and a subtask.
2. Fit row metadata to the available space. Keep the existing status icon and priority indicator, and leave the full values in details. Fit inline actions without cutting a label in half.
3. Check both panes, resize behavior, focus, selection, and the wide terminal tests. Run build, type and lint checks.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Reproduced missing IDs and titles in an 80-column terminal and in the shell test before the fix. Verified list and board after resizing from 80 to 210 and 195 columns respectively and back. The selected ID and reader stayed correct, wide characters stayed intact, and the wide view showed full status labels, progress, types, dates and actions. A clean build passed types, Biome, 36 focused tests and all 11 interactive tests including ASCII priority arrows. Reviewed the shared row formatter, action hit areas and Code Hygiene results.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Tasks and Kanban share a width-aware formatter. Tight rows preserve the ID and a title preview, using a status icon when needed. Details keep the full metadata. Inline action rows stop at the last complete control.
<!-- SECTION:FINAL_SUMMARY:END -->
