---
id: BACK-1071
title: Name the records a failed delete already changed
status: To Do
assignee: []
created_date: '2026-12-16T02:09:45Z'
labels: []
dependencies:
  - BACK-1062
references:
  - src/core/backlog.ts
  - src/utils/task-links.ts
type: bug
ordinal: 650000
workflow_history:
  - at: '2026-12-16T02:09:47Z'
    status: To Do
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
A delete first removes the deleted record from the records that name it, then removes the file and, with auto_commit, commits everything. When a write fails partway (for example an unwritable folder), the records already cleaned stay changed but the error names none of them, and a retry reports and commits only the rest. When the commit itself fails, the error says the record was deleted but not which records changed, although they are staged. Found in the reviews of BACK-1060 and BACK-1061; task delete (BACK-1059) behaves the same, because all deletes share one cleanup step.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 When a delete fails after changing other records, the error names every record it already changed.
- [ ] #2 When committing fails after a delete, the error names the deleted record and every changed record, so a person can finish with git commit.
- [ ] #3 Records that were not changed are not named.
- [ ] #4 Task, draft, milestone, document and decision delete all behave this way through the shared cleanup step.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 bun run check:types passes when TypeScript touched
- [ ] #2 bun run check . passes when formatting/linting touched
- [ ] #3 bun test (or scoped test) passes
<!-- DOD:END -->
