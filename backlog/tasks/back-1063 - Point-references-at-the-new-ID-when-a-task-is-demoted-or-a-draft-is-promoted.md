---
id: BACK-1063
title: Point references at the new ID when a task is demoted or a draft is promoted
status: To Do
assignee: []
created_date: '2026-12-15T22:38:43Z'
updated_date: '2026-12-15T22:57:33Z'
field_updated_at:
  content: '2026-12-15T22:57:33.039Z'
labels: []
dependencies:
  - BACK-1059
  - BACK-1021
references:
  - src/core/backlog.ts
  - src/utils/task-links.ts
type: bug
ordinal: 642000
workflow_history:
  - at: '2026-12-15T22:38:47Z'
    status: To Do
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Demoting a task or promoting a draft gives it a new ID. Today demote removes every dependency and reference to the old ID, so dependent tasks silently become ready, and promote leaves them behind, so the next draft created with that ID takes them over. The maintainer decided on 2026-12-15 that references follow the record to its new ID both ways, so a dependent task stays blocked by the same work.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 After a task is demoted, every task and draft (active, completed or archived) that depended on or referenced it names the new draft ID instead.
- [ ] #2 After a draft is promoted, every task and draft that depended on or referenced it names the new task ID instead.
- [ ] #3 Every way to demote or promote (the commands, `task edit --status`, the terminal UI and the browser) goes through one core step and reports the records it changed in the same form as task delete.
- [ ] #4 A record created later with the old ID is named by none of those records.
- [ ] #5 With auto_commit on, the move and the changed records are one commit.
- [ ] #6 The demote and promote help and the shipped records guide say that references follow the record to its new ID.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 bun run check:types passes when TypeScript touched
- [ ] #2 bun run check . passes when formatting/linting touched
- [ ] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
From the BACK-1021 review (2026-12-15): demoteTask returns a result object while promoteDraft returns the bare Task, and a module-local TaskDemotionResult sits next to TaskEditResult. When references start following the new ID, give demote and promote one result type that names the new record and the records changed.
<!-- SECTION:NOTES:END -->
