---
id: BACK-1054
title: Reject line breaks in Definition of Done items
status: Done
assignee:
  - '@codex'
created_date: '2026-12-15T22:23:53Z'
updated_date: '2026-12-16T07:52:31Z'
field_updated_at:
  status: '2026-12-16T07:52:31.915Z'
  assignee: '2026-12-16T07:51:04.704Z'
  content: '2026-12-16T07:52:31.915Z'
labels: []
dependencies: []
references:
  - src/core/backlog.ts
  - src/cli.ts
modified_files:
  - src/test/web-task-details-unsaved-navigation.test.tsx
  - src/utils/acceptance-criteria.ts
  - src/utils/task-builders.ts
  - src/core/backlog.ts
  - src/core/task-lifecycle.ts
  - src/utils/task-edit-builder.ts
  - src/cli.ts
  - src/guidelines/cli-instructions/task-creation.md
  - src/guidelines/cli-instructions/task-execution.md
  - src/guidelines/human-instructions/authoring.md
  - src/web/components/AcceptanceCriteriaEditor.tsx
  - src/web/components/TaskSections.tsx
  - src/test/server-drafts-endpoint.test.ts
type: bug
ordinal: 633000
workflow_history:
  - at: '2026-12-15T22:23:54Z'
    status: To Do
  - at: '2026-12-16T07:51:04Z'
    from: To Do
    status: In Progress
  - at: '2026-12-16T07:52:31Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3, 4], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
A Definition of Done item can hold a line break when it is typed in the web or passed to the CLI. The task file then stores the second line as an unindexed continuation that `task view` and the interfaces do not show, so the item reads differently in the file and in every view. BACK-796 made each acceptance criterion one logical line for the same reason. Definition of Done items should follow the same rule. Existing records stay as they are.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Creating, adding and replacing Definition of Done items rejects actual line breaks through the CLI and the browser server before any task change is written.
- [x] #2 The browser keeps a wrapping field for long Definition of Done text, rejects line breaks and keeps the last valid input.
- [x] #3 Valid items keep their check states, and edits keep notes and other sections unchanged.
- [x] #4 CLI help and the shipped instructions say that each Definition of Done item is one line, and that separate items are separate entries.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Keep the input intact through the CLI and HTTP adapters. Check each item before trimming in core and reuse the rule in the wrapping browser editor. Verify failed writes and checked items.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
CLI creation with a line break wrote no file. An invalid edit kept the same checksum, checked item and notes. HTTP edits including a trailing CR now fail before replacement. The wrapping editor rejects Enter and pasted breaks in existing items. Verified shipped help and creation guidance. Types, Biome, hygiene and 72 tests passed with one skip.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
CLI creation with a line break wrote no file. An invalid edit kept the same checksum, checked item and notes. HTTP edits including a trailing CR now fail before replacement. The wrapping editor rejects Enter and pasted breaks in existing items. Verified shipped help and creation guidance. Types, Biome, hygiene and 72 tests passed with one skip.
<!-- SECTION:FINAL_SUMMARY:END -->
