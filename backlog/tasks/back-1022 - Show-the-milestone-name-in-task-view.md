---
id: BACK-1022
title: Show the milestone name in task view
status: To Do
assignee: []
created_date: '2026-12-15T21:52:38Z'
labels: []
dependencies: []
references:
  - src/core/task-detail.ts
  - src/formatters/task-plain-text.ts
type: enhancement
ordinal: 601000
workflow_history:
  - at: '2026-12-15T21:52:39Z'
    status: To Do
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Tasks store a milestone by ID so that a rename does not touch every task. `backlog task view --plain` prints that stored value, so a reader sees "Milestone: m-0" and has to run `backlog milestone list` to learn which milestone it is. The terminal UI and the web already show the title for the same task. The line was written when tasks stored the title and was not updated when storage moved to IDs.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 `backlog task view <id> --plain` shows the milestone's title on the Milestone line, with its ID.
- [ ] #2 After `backlog milestone rename`, the same view shows the new title without the task file changing.
- [ ] #3 A task whose milestone is archived shows that milestone's title.
- [ ] #4 A task whose milestone value matches no milestone shows the stored value, as today.
- [ ] #5 `backlog draft view --plain` and `task view --plain` from a workspace root show the same line.
- [ ] #6 `task view --json` and `task list --json` keep `milestone` as the stored ID.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 bun run check:types passes when TypeScript touched
- [ ] #2 bun run check . passes when formatting/linting touched
- [ ] #3 bun test (or scoped test) passes
<!-- DOD:END -->
