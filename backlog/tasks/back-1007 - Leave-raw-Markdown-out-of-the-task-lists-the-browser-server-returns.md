---
id: BACK-1007
title: Leave raw Markdown out of the task lists the browser server returns
status: To Do
assignee: []
created_date: '2026-12-15T21:52:23Z'
labels: []
dependencies: []
references:
  - src/server/index.ts
type: enhancement
ordinal: 586000
workflow_history:
  - at: '2026-12-15T21:52:24Z'
    status: To Do
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
A task list holds summaries; details come from reading one task (maintainer decision, 2026-12-15). Since BACK-982 the web client asks the browser server for list rows without the raw Markdown body (`taskFields=parsed`), but the list endpoints still return each task's whole file in `rawContent` to any request that leaves the parameter out. Every new screen or caller that forgets it receives the complete Markdown of every task in the list, and the rule depends on each caller remembering a parameter.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 No task, draft or search list returned by the browser server contains `rawContent`, whether or not the request names `taskFields`.
- [ ] #2 Reading a single task or draft still returns its complete content.
- [ ] #3 The web board, task lists and search show the same tasks and fields as before.
- [ ] #4 No caller in this repository reads `rawContent` from a list response.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 bun run check:types passes when TypeScript touched
- [ ] #2 bun run check . passes when formatting/linting touched
- [ ] #3 bun test (or scoped test) passes
<!-- DOD:END -->
