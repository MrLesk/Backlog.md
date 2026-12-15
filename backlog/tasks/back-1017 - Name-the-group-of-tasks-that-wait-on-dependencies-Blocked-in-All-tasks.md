---
id: BACK-1017
title: Name the group of tasks that wait on dependencies "Blocked" in All tasks
status: To Do
assignee: []
created_date: '2026-12-15T21:52:33Z'
labels: []
dependencies: []
references:
  - src/web/components/SuperprojectTasksView.tsx
type: enhancement
ordinal: 596000
workflow_history:
  - at: '2026-12-15T21:52:34Z'
    status: To Do
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The workspace "All tasks" list groups open tasks into "In progress", "Ready up next" and "Backlog". The "Backlog" group holds the unstarted tasks that are not ready, which in practice means tasks waiting on a dependency. Everywhere else the product calls these tasks blocked. "Backlog" is also the product's name, so the heading tells the reader nothing about why the tasks are there.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 In "All tasks", the group of unstarted tasks that are not ready is headed "Blocked".
- [ ] #2 Every shipped language shows its own word for "Blocked" for this heading.
- [ ] #3 Which tasks appear in each group, and their order, do not change.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 bun run check:types passes when TypeScript touched
- [ ] #2 bun run check . passes when formatting/linting touched
- [ ] #3 bun test (or scoped test) passes
<!-- DOD:END -->
