---
id: BACK-1019
title: Show why an editor save was refused before the recovery file path
status: To Do
assignee: []
created_date: '2026-12-15T21:52:35Z'
labels: []
dependencies: []
references:
  - src/ui/task-lifecycle.ts
type: bug
ordinal: 598000
workflow_history:
  - at: '2026-12-15T21:52:36Z'
    status: To Do
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
When a person edits a task in their editor from the terminal and the save is refused, for example because the title was removed, Backlog keeps the edit in a recovery file and reports it in the footer. The footer line starts with the recovery path, which is about 130 characters on macOS. In an 80-column terminal the line is cut inside the path, so the reason never appears. The person cannot tell what to fix on the next try.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 After a refused editor save in an 80-column terminal, the footer shows the whole reason, for example "Keep the original task ID and a non-empty title."
- [ ] #2 The recovery file location is still shown, after the reason, on its own footer line when both do not fit on one.
- [ ] #3 The notice reads the same when the edit was started from Tasks, Kanban or Drafts.
- [ ] #4 A refused save without a recovery file shows only the reason, and every other edit outcome reads as before.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 bun run check:types passes when TypeScript touched
- [ ] #2 bun run check . passes when formatting/linting touched
- [ ] #3 bun test (or scoped test) passes
<!-- DOD:END -->
