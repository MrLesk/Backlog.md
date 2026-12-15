---
id: BACK-1064
title: >-
  Show the milestone name from the task detail in the terminal UI and the
  browser
status: To Do
assignee: []
created_date: '2026-12-15T22:57:21Z'
labels: []
dependencies:
  - BACK-1022
references:
  - src/ui/task-viewer-with-search.ts
  - src/web/components/TaskProperties.tsx
type: enhancement
ordinal: 643000
workflow_history:
  - at: '2026-12-15T22:57:25Z'
    status: To Do
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Since BACK-1022, core resolves a task's milestone once and puts it on the task detail as resolvedMilestone, and plain task view prints it. The terminal task viewer and the browser task properties still work out the milestone name with their own code, so a change to the rule has to be made in three places and an ambiguous stored value can show differently in each. Derived values are computed once in core and the interfaces only display them. The browser part edits a file that the web motion work in progress (BACK-920) is changing, so start after that lands.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The terminal task viewer and the browser show a task's milestone from the task detail's resolvedMilestone and do not resolve the stored value themselves.
- [ ] #2 A task whose milestone matches no milestone file shows the stored value in both, as plain task view does.
- [ ] #3 Choosing a milestone for a task in the terminal UI and the browser works as before.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 bun run check:types passes when TypeScript touched
- [ ] #2 bun run check . passes when formatting/linting touched
- [ ] #3 bun test (or scoped test) passes
<!-- DOD:END -->
