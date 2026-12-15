---
id: BACK-1027
title: >-
  Show the workspace's own project and label its counts in backlog workspace
  list
status: To Do
assignee: []
created_date: '2026-12-15T22:23:06Z'
labels: []
dependencies: []
references:
  - src/commands/workspace.ts
type: bug
ordinal: 606000
workflow_history:
  - at: '2026-12-15T22:23:08Z'
    status: To Do
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Every refusal at a workspace root sends the reader to backlog workspace list. That list leaves out the workspace's own project, which can own tasks, documents and decisions and is selected with --project '.'. A parent row prints a count for the project with its mounted projects above a count of its own tasks, and nothing says which is which. The terminal project switcher already lists the root.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 backlog workspace list prints the workspace's own project first, with its name and the selector '.', and --json has it as the first entry of projects.
- [ ] #2 The root row shows its prefix and status counts when it owns tasks, and it is still listed when it owns none.
- [ ] #3 Each parent row says which count covers the project with its mounted projects and which covers its own tasks.
- [ ] #4 With --project <parent>, the parent is listed first under its own key, and its descendants keep the keys and paths the unscoped list prints.
- [ ] #5 Rows of projects without children are unchanged.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 bun run check:types passes when TypeScript touched
- [ ] #2 bun run check . passes when formatting/linting touched
- [ ] #3 bun test (or scoped test) passes
<!-- DOD:END -->
