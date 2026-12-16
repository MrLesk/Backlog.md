---
id: BACK-1077
title: Show every nested task in manual order on the terminal board
status: Done
assignee:
  - '@codex'
created_date: '2026-12-16T20:34:55Z'
updated_date: '2026-12-16T20:37:10Z'
field_updated_at:
  content: '2026-12-16T20:37:10.353Z'
  status: '2026-12-16T20:37:10.353Z'
labels: []
dependencies: []
references:
  - src/ui/board.ts
  - src/utils/task-subtasks.ts
  - https://github.com/MrLesk/Backlog.md/issues/1260
  - https://github.com/MrLesk/Backlog.md/issues/1320
modified_files:
  - src/test/tui-app-shell.test.ts
  - src/utils/task-sorting.ts
  - src/utils/task-subtasks.ts
  - src/ui/board.ts
priority: high
type: bug
ordinal: 656000
workflow_history:
  - at: '2026-12-16T20:34:56Z'
    status: In Progress
  - at: '2026-12-16T20:37:10Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The terminal board only appends a parent’s direct children, so deeper tasks disappear and the column total is too low. Re-sorting those children by ID also overrides their manual order.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The terminal board shows each nested task once, beneath its nearest parent in the column, and counts all rows.
- [x] #2 Manual order applies to siblings, with the existing task ID fallback. Children with parents outside their column remain visible.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Exercise a rendered column with a parent, two children in reverse ID order and a grandchild. The narrow terminal test already covers different statuses but misses dropped descendants and sibling ordering. Use the shared hierarchy within each column and traverse its children in manual order. Verify the interactive board and related checks.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Before the change the terminal showed three rows, omitted the grandchild and put the higher ordinal first. The same terminal test now shows four in the expected order, and the 80-column test keeps a child visible across statuses. All 100 focused checks and 12 interactive terminal tests passed, along with types, Biome and readability review.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Use the shared hierarchy within each board column. Visit children in manual order down to the deepest task, retain the previous ID ordering for ties, and count only the rows actually shown.
<!-- SECTION:FINAL_SUMMARY:END -->
