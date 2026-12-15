---
id: BACK-1059
title: Clean archived drafts when a task is deleted
status: To Do
assignee: []
created_date: '2026-12-15T22:38:29Z'
labels: []
dependencies: []
references:
  - src/core/backlog.ts
  - src/utils/task-links.ts
type: bug
ordinal: 638000
workflow_history:
  - at: '2026-12-15T22:38:31Z'
    status: To Do
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Deleting a task removes it from the dependencies and references of other tasks and drafts and says which records it changed. The shared step reads only active drafts, so an archived draft keeps the deleted ID; when the ID is reused, a restored draft depends on an unrelated task. The guard that refuses to delete a task that still has subtasks also skips archived drafts, so a task can be deleted while an archived draft names it as parent. Task delete help and the shipped records guide already promise that archived records are cleaned. The milestone, draft, document and decision cleanups build on this step.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 After task delete, no archived draft keeps a dependency or reference to the deleted task, and the command names the archived drafts it changed.
- [ ] #2 Task delete is refused while an archived draft names the task as its parent, as it is for active subtasks.
- [ ] #3 Archived drafts are changed in place and stay archived.
- [ ] #4 With auto_commit on, the deletion and the changed archived drafts are one commit.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 bun run check:types passes when TypeScript touched
- [ ] #2 bun run check . passes when formatting/linting touched
- [ ] #3 bun test (or scoped test) passes
<!-- DOD:END -->
