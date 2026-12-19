---
id: BACK-1090
title: Require explicit clear flags for CLI list edits
status: Done
assignee:
  - '@codex'
created_date: '2026-12-19T04:38:22Z'
updated_date: '2026-12-19T04:50:32Z'
field_updated_at:
  status: '2026-12-19T04:50:32.570Z'
  content: '2026-12-19T04:50:32.570Z'
labels: []
dependencies: []
references:
  - commands
modified_files:
  - src/test/cli-task-view-edit.test.ts
  - src/test/cli-draft-edit.test.ts
  - src/test/cli-doc-decision-board.test.ts
  - src/cli.ts
  - src/core/task-fields.ts
  - src/test/core.test.ts
  - MIGRATING-TO-2.0.md
  - CLI-INSTRUCTIONS.md
  - ADVANCED-CONFIG.md
  - src/guidelines/cli-instructions/records.md
  - AGENTS.md
  - src/test/cli-upgrade-v1.test.ts
type: bug
ordinal: 668000
workflow_history:
  - at: '2026-12-19T04:38:23Z'
    status: To Do
  - at: '2026-12-19T04:38:42Z'
    from: To Do
    status: In Progress
  - at: '2026-12-19T04:50:32Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
During a 1.x upgrade check, passing an empty label to task edit erased both existing labels in 2.0. Scripts can expand missing values to empty strings and erase work across multiple records. The same issue affects other list edits and document labels.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Task, draft and document list edits reject blank values with the matching clear flag before any part of the edit is applied, including a batch edit.
- [x] #2 Explicit clear flags still work. Task and draft edits use --clear-assignees with existing assignment confirmation, while -a "" on create still bypasses the configured default.
- [x] #3 CLI help, the agent guide, the CLI reference, the migration guide and the contributor list rule explain the new behavior.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Cover blank CLI inputs and explicit clears on populated records, including batch edits and assignee confirmations, and reproduce failures.
2. Validate list inputs in the shared command paths before writing. Preserve existing nonempty flags, create defaults and assignment checks.
3. Align shipped help, agent and contributor instructions and the upgrade guide. Verify focused suites, compiled CLI behavior, types and lint.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Reproduced data loss on task, draft, document and batch edits, including a full acceptance checklist. Moved validation ahead of the 1.x upgrade after an isolated test showed that even a refused first edit could change records. Create-time defaults and scalar fields keep their existing behavior.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Blank list inputs reject the entire edit. Use explicit clear flags, including --clear-assignees with the existing task confirmation. Verified on Bun 1.5.0 with 265 focused tests and a 104-test pass covering the final checklist changes. The native build passed 69 blank-flag cases, checklist, assignment, first-use and packaging checks. Types, Biome and changed-line review passed.
<!-- SECTION:FINAL_SUMMARY:END -->

## Questions & answers

<!-- SECTION:QUESTIONS:BEGIN -->
### Q1

Asked 2026-12-19T04:38:43Z by @codex

> How should an edit handle an empty list flag, including the assignee flag?

Answered 2026-12-19T04:38:44Z by @alex

> Reject the entire edit, keep all data, and suggest the matching --clear-* flag. Add --clear-assignees for edits. Keep the create-time default override.
<!-- SECTION:QUESTIONS:END -->
