---
id: BACK-1037
title: Hide the empty Tasks without milestone row in the terminal Milestones tab
status: To Do
assignee: []
created_date: '2026-12-15T22:23:24Z'
labels: []
dependencies: []
references:
  - src/ui/views/milestones-view.ts
type: bug
ordinal: 616000
workflow_history:
  - at: '2026-12-15T22:23:25Z'
    status: To Do
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
When every task has a milestone, the terminal Milestones tab still lists 'Tasks without milestone (0/0)' first and selects it, so the person lands on an empty row and the pane title counts one milestone too many. The browser already hides this group when it has no tasks.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 When no task lacks a milestone, the Milestones tab does not list Tasks without milestone and selects the first milestone.
- [ ] #2 When some task has no milestone, the row still appears first.
- [ ] #3 The pane title counts only the rows listed.
- [ ] #4 Terminal and browser follow the same rule for this group.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 bun run check:types passes when TypeScript touched
- [ ] #2 bun run check . passes when formatting/linting touched
- [ ] #3 bun test (or scoped test) passes
<!-- DOD:END -->
