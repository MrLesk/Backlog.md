---
id: BACK-1021
title: Print the new ID when a task is demoted or a draft is promoted
status: To Do
assignee: []
created_date: '2026-12-15T21:52:37Z'
labels: []
dependencies: []
references:
  - src/cli.ts
  - src/core/backlog.ts
type: enhancement
ordinal: 600000
workflow_history:
  - at: '2026-12-15T21:52:38Z'
    status: To Do
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Demoting a task gives it a draft ID, and promoting a draft gives it a task ID. `backlog task demote` and `backlog draft promote` confirm with the old ID only, so the next command on that record fails with "not found" and the caller has to list records and match titles. A round trip can turn CHK-1 into CHK-4 without either command saying so. Every other command that creates a record or changes its ID prints the new ID. Short confirmations are deliberate (BACK-899), but the new ID is the one fact the caller cannot know.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 `backlog task demote <id>` prints the ID the record now has as a draft.
- [ ] #2 `backlog draft promote <id>` prints the ID the record now has as a task.
- [ ] #3 The ID printed by each command can be passed to `draft view` or `task view` right away.
- [ ] #4 Each confirmation names both IDs on one line and still starts with the words it starts with today.
- [ ] #5 `backlog task demote --help` says that the task gets a draft ID.
- [ ] #6 A test runs both commands and reads the record back by the printed ID.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 bun run check:types passes when TypeScript touched
- [ ] #2 bun run check . passes when formatting/linting touched
- [ ] #3 bun test (or scoped test) passes
<!-- DOD:END -->
