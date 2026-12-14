---
id: BACK-988
title: Keep terminal shortcuts usable when filters leave no selected task
status: Done
assignee:
  - '@codex'
created_date: '2026-12-14T01:30:35Z'
updated_date: '2026-12-14T01:36:14Z'
field_updated_at:
  status: '2026-12-14T01:36:14.348Z'
  content: '2026-12-14T01:36:14.348Z'
labels: []
dependencies: []
references:
  - task-browser
  - terminal-widgets
  - terminal-board
  - src/ui/footer-content.ts
  - src/ui/task-viewer-with-search.ts
  - src/ui/board.ts
modified_files:
  - src/test/tui-app-shell.test.ts
  - src/ui/footer-content.ts
  - src/ui/board.ts
  - src/ui/task-viewer-with-search.ts
type: bug
ordinal: 567000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
In Tasks, pressing U on a board with no pending questions leaves an empty result with Edit, Questions, Comment and Yank in the footer. The shortcut to clear Needs feedback disappears. Kanban also advertises Details, Edit, Move, Archive and Yank on an empty column.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 When no task is selected, keep only usable hints in the Tasks and Kanban footers. Retain the filter controls, Help, Quit and working navigation.
- [x] #2 Removing a filter or selecting a populated column restores task shortcuts, including the correct mouse actions. Do not change any filters, task state or key bindings.
- [x] #3 Verify in the shell at narrow and regular widths. Run the relevant interactive, type, style and build checks.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Filter a project with no open questions in Tasks and Kanban, check an empty column, then clear the filter and compare the shortcuts to the available actions.
2. Keep the existing footer and click handling. Show task actions only with a selection, and keep search and filter controls available in empty views.
3. Exercise feedback filtering, click-to-clear and selection changes through the terminal shell. Check 64 and 80 columns, run the interactive terminal suite and verify the build.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
On the project board U reproduced stale shortcuts in both views. The two shell tests failed before the change. Returning from filtered Kanban to Tasks exposed a second missing refresh. Now both tests check both directions, resize to 64 columns and click U to restore the same task. The ID is visible even where Kanban truncates a long title. At 80 columns, moving between empty and populated columns also restored the right actions. All 109 focused tests and 11 compiled interactive tests passed, along with Bun and TypeScript checks, Biome, codehygiene and the build.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Task actions follow the current selection on the board and list. An empty list offers filters and New. The first render applies the saved filters once before focusing the available pane.
<!-- SECTION:FINAL_SUMMARY:END -->
