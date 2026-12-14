---
id: BACK-996
title: Follow confirmed file renames in task architecture
status: Done
assignee:
  - '@codex'
created_date: '2026-12-14T21:34:49Z'
updated_date: '2026-12-14T21:56:33Z'
field_updated_at:
  status: '2026-12-14T21:56:33.124Z'
  content: '2026-12-14T21:56:33.124Z'
labels: []
dependencies: []
references:
  - git-operations
  - src/core/groma-references.ts
  - src/ui/components/task-architecture.ts
modified_files:
  - src/test/tui-app-shell.test.ts
  - src/git/operations.ts
  - src/core/groma-references.ts
  - src/guidelines/human-instructions/overview.md
type: bug
ordinal: 575000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
After a file moves, the task should keep its original modified files and references. When a developer opens Architecture from the task in the terminal, the saved component at the new path should still be discoverable without a running Groma server.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The Tasks and Kanban architecture reader follows confirmed Git renames from a task path to the saved owner in the selected project, including staged and committed moves.
- [x] #2 Unrelated files, deleted files and ambiguous moves do not create links. Existing exact file and element links still work without Git and when filesystem-only mode is enabled.
- [x] #3 Reading the architecture keeps the original task history, references and file search unchanged. The shipped guide explains how the lookup works.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Extend the existing Tasks and Kanban architecture flow with a real Git move. Check the original task and the component shown after the move.
2. Resolve missing project paths on demand in the saved architecture reader. Consult Git locally for confirmed renames, keep exact matches, and never write changes to a task.
3. Document the behavior, check the terminal flow and the related server and history tests, and run types, Biome and review.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
The first terminal regression lost both owners after a move. The Tasks and Kanban reader now checks exact IDs and source files in the selected project, then consults read-only local Git for missing paths. Reading still works with filesystem-only settings. No Git lookup runs when the browser requests IDs alone.
Cold and complexity reviews caught deleted destinations that reappeared, destinations that had moved before being reused, and extensionless root files. Reproduced each in a real checkout and verified the fixes. Git records are read newest first so a move can only lead to later moves. A deleted or ambiguous source cannot point to an unrelated owner.
The focused CLI, search, server and terminal suites passed 61 tests. The saved task stayed byte-identical through Ctrl+G. A real Backlog history check returned the two known renamed tests and skipped a deleted test and an unknown path. The compiled instructions include the lookup and search rule. Six compiled interactive terminal tests, types and Biome passed. Code Hygiene reported no findings in changed lines.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Task Architecture follows confirmed staged and committed Git renames in the selected project. The terminal keeps the task and its search paths as recorded. Deleted and ambiguous paths do not add owners. Verified with the real terminal reader, local Git histories and the compiled CLI.
<!-- SECTION:FINAL_SUMMARY:END -->
