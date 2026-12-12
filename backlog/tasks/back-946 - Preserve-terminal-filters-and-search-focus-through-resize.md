---
id: BACK-946
title: Preserve terminal filters and search focus through resize
status: Done
assignee:
  - '@codex'
created_date: '2026-12-12T18:12:02Z'
updated_date: '2026-12-12T18:20:16Z'
labels: []
dependencies: []
references:
  - src/ui/components/filter-header.ts
  - src/ui/board.ts
  - src/ui/task-viewer-with-search.ts
modified_files:
  - src/test/tui-app-shell.test.ts
  - src/ui/components/filter-header.ts
  - src/ui/task-viewer-with-search.ts
  - src/ui/board.ts
type: bug
ordinal: 526000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
When a terminal goes from 110 to 80 columns, the Tasks filter bar clips Priority and the active search stops accepting keystrokes. Left also exits a non-empty search before reaching the start.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 All visible filter controls wrap inside Tasks and Kanban after a resize even when the row count stays the same.
- [x] #2 A search keeps its query and keyboard focus across width and row changes. Left and Right move inside text and switch controls only at an edge.
- [x] #3 Changing the layout does not steal focus from task controls or change the selected project.
- [x] #4 Backspace edits at the cursor and Enter returns to the filtered view without triggering tab commands.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Exercise the running Tasks and Kanban screens with active search. Check edits, a filter that changes rows without a height change, and the same controls after reflow.
2. Reposition existing label and input widgets using the new row assignment so a resize retains focus. Apply the same edge rule to both arrow keys.
3. Verify keyboard and mouse behavior in the shell tests and in an isolated terminal.

The legacy textbox removed the last character when Backspace was pressed inside the query. Enter also left an inactive search field. Use the fork's existing single-line TextInput, already used in the terminal text prompt. Keep the tab shortcuts inactive for text entry, use its cursor to switch filters at the edges, and check Backspace, paste and Enter.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
The old input could lose the edit on resize, left the field on the first Left, and removed the last character for Backspace in the middle. Both shell tests reproduced the regressions. TextInput handles cursor edits and paste. A first layout change caused an extra render in three task composer tests. The header now starts at its measured height, and the original single-render tests pass.

In a disposable nested project, switched between Tasks and Kanban, resized from 110 to 80 and 64 columns, edited and pasted a query and opened the saved architecture via Ctrl+G. Focus stayed with Storefront Web and its task. Type and Biome checks, 100 task and board tests, 11 interactive tests and code hygiene passed. All 446 fork tests passed with color enabled. The first run inherited NO_COLOR=1, which suppressed the colors expected by its real terminal test.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Resize moves the existing search and filter controls into their new rows. Search uses the existing TextInput widget for cursor edits, and pressing Enter returns to the results. Verified in both task views and a nested project.
<!-- SECTION:FINAL_SUMMARY:END -->
