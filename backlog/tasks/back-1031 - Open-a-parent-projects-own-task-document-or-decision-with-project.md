---
id: BACK-1031
title: Open a parent project's own task, document or decision with --project
status: Done
assignee:
  - '@codex'
created_date: '2026-12-15T22:23:14Z'
updated_date: '2026-12-16T07:42:57Z'
field_updated_at:
  status: '2026-12-16T07:38:40.506Z'
  assignee: '2026-12-16T07:37:14.053Z'
  content: '2026-12-16T07:42:57.587Z'
labels: []
dependencies:
  - BACK-1009
  - BACK-1028
references:
  - src/commands/subproject-read.ts
  - src/cli.ts
modified_files:
  - src/test/workspace-list.test.ts
  - src/core/superproject-queries.ts
type: bug
ordinal: 610000
workflow_history:
  - at: '2026-12-15T22:23:17Z'
    status: To Do
  - at: '2026-12-16T07:37:14Z'
    from: To Do
    status: In Progress
  - at: '2026-12-16T07:38:40Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
From a workspace root, `backlog --project commerce decision view decision-1` answers that decision-1 exists in several projects and suggests selectors that lead back to the same answer, while `decision edit` with the same selector changes commerce's own record. Documents behave the same way. Since BACK-1009, tasks do too: `task view` and bare `backlog task <id>` with `--project <parent>` look across the parent and its mounted projects, while `task edit` changes only the parent's own task. Every mismatch fails closed, but projects often share a task prefix, so a person or agent cannot read a parent project's own record with the selector they use to edit it, and a read and an edit with the same selector address different records.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 `task view`, bare `task <id>`, `decision view` and `doc view` with `--project <parent>` open the parent's own record when it has one with that ID.
- [x] #2 When the parent has no record with that ID but several of its mounted projects do, the message lists selectors that each open one of them.
- [x] #3 A read and an edit with the same `--project` value and ID address the same record.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Use one workspace record lookup for tasks, documents and decisions. Check an explicitly selected parent first, then resolve or report ambiguity among its mounted projects.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
The selected parent wins for its own record. With no parent match the shared lookup still requires a unique descendant. Verified an edit followed by both task reads, document and decision reads, two child matches, and unqualified refusal. The regression failed before the change. All 31 focused tests, types and Biome pass.

Final review simplified the selected parent lookup to one tree walk and kept the unqualified ambiguity check when both roots coincide. Types, Biome, 53 workspace and terminal checks passed.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
The selected parent wins for its own record. With no parent match the shared lookup still requires a unique descendant. Verified an edit followed by both task reads, document and decision reads, two child matches, and unqualified refusal. The regression failed before the change. All 31 focused tests, types and Biome pass.
<!-- SECTION:FINAL_SUMMARY:END -->
