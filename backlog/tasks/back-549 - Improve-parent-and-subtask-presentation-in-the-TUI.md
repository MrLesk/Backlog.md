---
id: BACK-549
title: Improve parent and subtask presentation in the TUI
status: Done
assignee:
  - '@codex'
created_date: '2026-07-16T21:50:00Z'
updated_date: '2026-12-21T20:18:40Z'
field_updated_at:
  status: '2026-12-21T20:18:40.242Z'
  assignee: '2026-12-21T19:49:02.916Z'
  content: '2026-12-21T20:18:40.242Z'
labels: []
dependencies: []
references:
  - task-browser
  - terminal-board
  - src/ui/task-row.ts
modified_files:
  - src/test/tui-app-shell.test.ts
  - src/ui/task-row.ts
  - src/ui/components/task-outline.ts
  - src/ui/task-viewer-with-search.ts
  - src/ui/board.ts
  - src/ui/footer-content.ts
  - src/ui/components/help-popup.ts
ordinal: 196000
workflow_history:
  - at: '2026-12-21T19:49:02Z'
    from: To Do
    status: In Progress
  - at: '2026-12-21T20:18:40Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3, 4, 5, 6, 7, 8], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Improve how the TUI presents existing parent and subtask relationships across list, board, and task detail views. Make hierarchy, status, progress, and keyboard navigation clear in normal and narrow terminals while preserving the current task model and mutation behavior.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 List, board, and task detail views clearly distinguish parent tasks from child tasks and show each related task’s ID, title, and status.
- [x] #2 Parent progress summarizes completed children using the project’s configured terminal-status semantics, while tasks with no children retain an uncluttered no-child state.
- [x] #3 Keyboard navigation between parent and child tasks preserves predictable selection, scrolling, focus, and focus return when entering and leaving details.
- [x] #4 Children in different statuses, tasks with many children, and tasks with nested descendants remain discoverable and readable across list, board, and detail views.
- [x] #5 The change does not alter task or subtask creation, editing, ordering, movement behavior, or the semantics of parent-child relationships.
- [x] #6 Normal and narrow terminal layouts avoid clipping hierarchy, identifiers, status, progress, and navigation cues, and their contextual help remains usable.
- [x] #7 Rendered QA covers list, board, and task detail views in normal and narrow terminals for no-child, cross-status, many-child, and nested-child cases.
- [x] #8 Automated tests cover hierarchy rendering, terminal-status progress, keyboard navigation, selection and focus return, and no-child, cross-status, many-child, nested, and narrow-layout edge cases.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bunx tsc --noEmit passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Review the proposed wide and narrow layouts and keyboard flow with Alex before implementation.
2. Use the existing hierarchy and configured final status for direct child counts. Mark children and parent progress in the existing list and board rows without regrouping tasks or duplicating cards.
3. Show the parent and direct children in a shared section of list and board details. Preview three children, then show the remaining count. Let O open a scrollable outline with the parent and all direct children across statuses. Enter opens the selected task, Esc returns to the previous selection and scroll position.
4. Extend rendered terminal tests for navigation, cross-status progress, narrow widths and nested tasks. Check both widths interactively, run types, lint and focused tests, then review the diff.

5. Use one task per selectable board item at both heights. Keep the ID on the left with progress beneath it at 100 columns or fewer. Above 100 use a single line with progress on the right. Verify resizing, movement and keyboard and pointer selection at the boundary.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Compared the browser and terminal using the same seven-task checkout project. At 126 columns the task viewer shows the parent and a count only. At 80 columns a board card has about 22 cells, and its popup shows only the parent ID. The browser lists direct children across statuses with a separate count per level.

Compared the browser and terminal with a three-level checkout hierarchy. In the compiled CLI, verified the list, board, and details at 80 and 126 columns with an unrelated task, a child with its own children in different statuses, and a parent with 19 children. End reached the last child. The selected child stayed active through 80, 100, 101, and 126 columns. Rendered tests also cover both card lines, focus return, and a custom final status. 177 focused tests and 12 interactive tests passed. Bun type checks, tsc, lint, formatting, build, and compiled smoke checks passed. Code Hygiene reported no findings in changed lines.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Kanban cards keep IDs on the left and use two lines through 100 columns and one line above. List and board rows mark children and show direct child progress. Task details preview the parent and up to three children. O opens a scrollable outline across statuses. Enter opens a related task for reading and Esc returns to the previous selection. Ordering, movement, filters, and task records keep their existing behavior.
<!-- SECTION:FINAL_SUMMARY:END -->

## Questions & answers

<!-- SECTION:QUESTIONS:BEGIN -->
### Q1

Asked 2026-12-21T19:50:23Z by @codex

> Approve compact child and progress markers, a three-child preview in details, and O for a scrollable outline with Enter to open and Esc to return, keeping the existing order and status columns?

Answered 2026-12-21T20:08:46Z by @codex

> Alex requested implementation with one-line board cards above 100 columns and two lines below. Use two lines at 100. Keep IDs left aligned, inline parent and child links in task details and the outline on Kanban.
<!-- SECTION:QUESTIONS:END -->
