---
id: BACK-1061
title: >-
  Remove a deleted draft from the tasks and drafts that depend on or reference
  it
status: To Do
assignee: []
created_date: '2026-12-15T22:38:34Z'
labels: []
dependencies:
  - BACK-1060
references:
  - src/core/backlog.ts
  - src/server/project.ts
type: bug
ordinal: 640000
workflow_history:
  - at: '2026-12-15T22:38:38Z'
    status: To Do
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
A task or draft can depend on or reference a draft. Deleting that draft leaves the dependency behind, and the next draft created takes the same ID. The dependent task then shows "unknown task ID" or points at an unrelated draft. Task delete already removes such links and reports them, and draft delete should do the same.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 After backlog draft delete, no task on the board, no completed or archived task and no draft, active or archived, keeps a dependency or reference to the deleted draft.
- [ ] #2 The command prints the records it changed in the same form as backlog task delete, and the terminal UI and the browser report the same records.
- [ ] #3 A draft created after the delete with the same ID is not a dependency of any record.
- [ ] #4 With auto_commit on, the deletion and the changed records are one commit.
- [ ] #5 The shipped records guide says that draft delete removes these links.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 bun run check:types passes when TypeScript touched
- [ ] #2 bun run check . passes when formatting/linting touched
- [ ] #3 bun test (or scoped test) passes
<!-- DOD:END -->
