---
id: BACK-1054
title: Reject line breaks in Definition of Done items
status: To Do
assignee: []
created_date: '2026-12-15T22:23:53Z'
labels: []
dependencies: []
references:
  - src/core/backlog.ts
  - src/cli.ts
type: bug
ordinal: 633000
workflow_history:
  - at: '2026-12-15T22:23:54Z'
    status: To Do
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
A Definition of Done item can hold a line break when it is typed in the web or passed to the CLI. The task file then stores the second line as an unindexed continuation that `task view` and the interfaces do not show, so the item reads differently in the file and in every view. BACK-796 made each acceptance criterion one logical line for the same reason. Definition of Done items should follow the same rule. Existing records stay as they are.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Creating, adding and replacing Definition of Done items rejects actual line breaks through the CLI and the browser server before any task change is written.
- [ ] #2 The browser keeps a wrapping field for long Definition of Done text, rejects line breaks and keeps the last valid input.
- [ ] #3 Valid items keep their check states, and edits keep notes and other sections unchanged.
- [ ] #4 CLI help and the shipped instructions say that each Definition of Done item is one line, and that separate items are separate entries.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 bun run check:types passes when TypeScript touched
- [ ] #2 bun run check . passes when formatting/linting touched
- [ ] #3 bun test (or scoped test) passes
<!-- DOD:END -->
