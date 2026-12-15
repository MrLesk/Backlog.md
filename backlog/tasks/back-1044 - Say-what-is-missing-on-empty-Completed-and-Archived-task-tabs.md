---
id: BACK-1044
title: Say what is missing on empty Completed and Archived task tabs
status: To Do
assignee: []
created_date: '2026-12-15T22:23:36Z'
labels: []
dependencies: []
references:
  - src/web/components/TaskList.tsx
  - src/web/components/TasksPage.tsx
type: bug
ordinal: 623000
workflow_history:
  - at: '2026-12-15T22:23:37Z'
    status: To Do
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
In the browser task list, the Completed and Archived tabs say No tasks yet when they are empty, even in a project with many tasks. Completed lists tasks moved off the board by cleanup, not tasks with a Done status, so a project with Done tasks on the board often shows an empty Completed tab. The current text tells people their project is empty.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 An empty Completed tab says no tasks have been completed off the board and names the cleanup that moves finished tasks there
- [ ] #2 An empty Archived tab says there are no archived tasks
- [ ] #3 The Active tab keeps No tasks yet
- [ ] #4 Every interface language has both texts
- [ ] #5 A test covers the empty Completed tab
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 bun run check:types passes when TypeScript touched
- [ ] #2 bun run check . passes when formatting/linting touched
- [ ] #3 bun test (or scoped test) passes
<!-- DOD:END -->
