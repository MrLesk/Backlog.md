---
id: BACK-1042
title: Link task IDs in the workspace's own documents and decisions
status: To Do
assignee: []
created_date: '2026-12-15T22:23:33Z'
labels: []
dependencies: []
references:
  - src/web/components/WorkspaceRecords.tsx
  - src/web/components/TaskLink.tsx
type: bug
ordinal: 621000
workflow_history:
  - at: '2026-12-15T22:23:35Z'
    status: To Do
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
A workspace root document that mentions [[ORB-1]] or ORB-1 shows plain text, and a parent project's documents do not link their own task IDs either, because those pages are given no tasks to link. In a project, the same text links to the task. People write these documents to tie workspace decisions to the work they govern, so the link matters.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A task ID of the workspace root in a root document or decision is a link that opens that task
- [ ] #2 A parent project's task ID in its own document or decision is a link that opens that task
- [ ] #3 Hover cards and Cmd or Ctrl click on these links lead to the same task page
- [ ] #4 Opening these pages creates no backlog folder in the root or parent project
- [ ] #5 A test covers a linked root task ID in a root document
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 bun run check:types passes when TypeScript touched
- [ ] #2 bun run check . passes when formatting/linting touched
- [ ] #3 bun test (or scoped test) passes
<!-- DOD:END -->
