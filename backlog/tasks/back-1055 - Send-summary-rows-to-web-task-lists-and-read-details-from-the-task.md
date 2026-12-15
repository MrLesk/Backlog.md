---
id: BACK-1055
title: Send summary rows to web task lists and read details from the task
status: To Do
assignee: []
created_date: '2026-12-15T22:23:55Z'
labels: []
dependencies:
  - BACK-1007
references:
  - src/server/index.ts
  - src/web/lib/api.ts
type: enhancement
ordinal: 634000
workflow_history:
  - at: '2026-12-15T22:23:57Z'
    status: To Do
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The maintainer decided that a task list holds entries and that details come from reading one task (2026-12-15). After BACK-1007 the browser server no longer sends raw Markdown in lists, but every task and draft row still carries the parsed task body and an absolute file path; in the review playground the body is 38% of a row. The board, lists and search need only what they show, and the task panel can read the full task when it opens. This lands after the web motion work of BACK-920, which changes the same components.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Task and draft rows in the browser server's list, board, search, overview and statistics responses carry only the values the web shows for a row, card or search result.
- [ ] #2 No row carries the task body sections or an absolute file path.
- [ ] #3 Opening a task or draft in the web reads it in full, and the panel and page show the same content as before.
- [ ] #4 The board, task lists, search, statistics and overview show the same records and values as before, and text search still finds tasks by their body text.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 bun run check:types passes when TypeScript touched
- [ ] #2 bun run check . passes when formatting/linting touched
- [ ] #3 bun test (or scoped test) passes
<!-- DOD:END -->
