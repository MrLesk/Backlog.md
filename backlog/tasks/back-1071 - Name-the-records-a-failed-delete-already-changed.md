---
id: BACK-1071
title: Name the records a failed delete already changed
status: Done
assignee:
  - '@codex'
created_date: '2026-12-16T02:09:45Z'
updated_date: '2026-12-16T08:14:34Z'
field_updated_at:
  status: '2026-12-16T08:14:34.341Z'
  assignee: '2026-12-16T08:12:13.967Z'
  content: '2026-12-16T08:14:34.341Z'
labels: []
dependencies:
  - BACK-1062
references:
  - src/core/backlog.ts
  - src/utils/task-links.ts
modified_files:
  - src/test/cli-task-delete.test.ts
  - src/core/backlog.ts
type: bug
ordinal: 650000
workflow_history:
  - at: '2026-12-16T02:09:47Z'
    status: To Do
  - at: '2026-12-16T08:12:13Z'
    from: To Do
    status: In Progress
  - at: '2026-12-16T08:14:34Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3, 4], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
A delete first removes the deleted record from the records that name it, then removes the file and, with auto_commit, commits everything. When a write fails partway (for example an unwritable folder), the records already cleaned stay changed but the error names none of them, and a retry reports and commits only the rest. When the commit itself fails, the error says the record was deleted but not which records changed, although they are staged. Found in the reviews of BACK-1060 and BACK-1061; task delete (BACK-1059) behaves the same, because all deletes share one cleanup step.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 When a delete fails after changing other records, the error names every record it already changed.
- [x] #2 When committing fails after a delete, the error names the deleted record and every changed record, so a person can finish with git commit.
- [x] #3 Records that were not changed are not named.
- [x] #4 Task, draft, milestone, document and decision delete all behave this way through the shared cleanup step.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Track the saved IDs at each successful write in the shared delete cleanup. Include them in errors before or after removal, including qualified links in workspace projects. Verify a failed draft write and a failed commit.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Each successful save adds its ID to one report, including qualified IDs in other workspace projects. A failed write names only those saved records. A failure after removal identifies the deleted record and the saved ones. Both failure scenarios were reproduced before the change and passed afterwards. Types, Biome, code hygiene and 156 focused tests passed.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Each successful save adds its ID to one report, including qualified IDs in other workspace projects. A failed write names only those saved records. A failure after removal identifies the deleted record and the saved ones. Both failure scenarios were reproduced before the change and passed afterwards. Types, Biome, code hygiene and 156 focused tests passed.
<!-- SECTION:FINAL_SUMMARY:END -->
