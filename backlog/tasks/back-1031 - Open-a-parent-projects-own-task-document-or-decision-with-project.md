---
id: BACK-1031
title: Open a parent project's own task, document or decision with --project
status: To Do
assignee: []
created_date: '2026-12-15T22:23:14Z'
updated_date: '2026-12-16T01:02:22Z'
field_updated_at:
  content: '2026-12-16T01:02:22.157Z'
labels: []
dependencies:
  - BACK-1009
  - BACK-1028
references:
  - src/commands/subproject-read.ts
  - src/cli.ts
type: bug
ordinal: 610000
workflow_history:
  - at: '2026-12-15T22:23:17Z'
    status: To Do
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
From a workspace root, `backlog --project commerce decision view decision-1` answers that decision-1 exists in several projects and suggests selectors that lead back to the same answer, while `decision edit` with the same selector changes commerce's own record. Documents behave the same way. Since BACK-1009, tasks do too: `task view` and bare `backlog task <id>` with `--project <parent>` look across the parent and its mounted projects, while `task edit` changes only the parent's own task. Every mismatch fails closed, but projects often share a task prefix, so a person or agent cannot read a parent project's own record with the selector they use to edit it, and a read and an edit with the same selector address different records.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 `task view`, bare `task <id>`, `decision view` and `doc view` with `--project <parent>` open the parent's own record when it has one with that ID.
- [ ] #2 When the parent has no record with that ID but several of its mounted projects do, the message lists selectors that each open one of them.
- [ ] #3 A read and an edit with the same `--project` value and ID address the same record.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 bun run check:types passes when TypeScript touched
- [ ] #2 bun run check . passes when formatting/linting touched
- [ ] #3 bun test (or scoped test) passes
<!-- DOD:END -->
