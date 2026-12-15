---
id: BACK-1008
title: Say that a task can only depend on tasks in its own project
status: To Do
assignee: []
created_date: '2026-12-15T21:52:24Z'
labels: []
dependencies: []
references:
  - src/core/backlog.ts
  - src/cli.ts
  - src/guidelines/cli-instructions/workspace.md
type: bug
ordinal: 587000
workflow_history:
  - at: '2026-12-15T21:52:25Z'
    status: To Do
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
In a workspace, a person or agent who makes CHK-1 depend on AUTH-1 is told the dependency does not exist and to create it first, although search finds AUTH-1 in another project. Each project keeps its own task IDs, so the refusal is right. The message sends the reader in circles, and neither the help nor a guide states the rule. The same text appears in the CLI, the terminal and the browser.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A dependency on an ID that is not a task of the same project is refused with a message that says the ID was not found in this project and that a task can only depend on tasks in its own project.
- [ ] #2 The message no longer tells the reader to create the missing tasks.
- [ ] #3 The help for the dependency option of task create and task edit says that dependencies are tasks of the same project.
- [ ] #4 The workspace guide printed by backlog agent-instructions at a workspace root states the rule, and the task creation guide no longer suggests dependencies across projects.
- [ ] #5 A refused create or edit changes no file, and dependencies inside one project work as before.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 bun run check:types passes when TypeScript touched
- [ ] #2 bun run check . passes when formatting/linting touched
- [ ] #3 bun test (or scoped test) passes
<!-- DOD:END -->
