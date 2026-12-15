---
id: BACK-1025
title: Say in milestone help what remove, archive and delete each do
status: To Do
assignee: []
created_date: '2026-12-15T21:52:41Z'
labels: []
dependencies: []
references:
  - src/cli.ts
  - CLI-INSTRUCTIONS.md
type: docs
ordinal: 604000
workflow_history:
  - at: '2026-12-15T21:52:42Z'
    status: To Do
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Milestones have three commands that sound alike. `backlog milestone remove` is described as "remove a milestone file", but it moves the file to the archive and clears, keeps or reassigns the milestone on its tasks. `milestone archive` moves the file and leaves the tasks alone. `milestone delete` is the only one that deletes, and only for an archived milestone. 2.0 adds `milestone list --archived`, `restore` and `delete`, so a removed milestone now visibly sits in the archive and the old wording misleads.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 `backlog milestone --help` lets a reader tell remove, archive and delete apart from their one-line descriptions.
- [ ] #2 `backlog milestone remove --help` says that the milestone file moves to the archive and can be restored or deleted from there.
- [ ] #3 `backlog milestone archive --help` says that tasks keep their milestone.
- [ ] #4 The milestone table in CLI-INSTRUCTIONS.md describes the three commands the same way.
- [ ] #5 No command changes what it does or prints when it runs.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 bun run check:types passes when TypeScript touched
- [ ] #2 bun run check . passes when formatting/linting touched
- [ ] #3 bun test (or scoped test) passes
<!-- DOD:END -->
