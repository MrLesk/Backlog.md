---
id: BACK-1072
title: Give the browser's task list and search the same filter rules as the CLI
status: To Do
assignee: []
created_date: '2026-12-16T02:28:28Z'
labels: []
dependencies:
  - BACK-1053
references:
  - src/server/project.ts
  - src/core/search-filters.ts
  - src/core/project-list-queries.ts
type: bug
ordinal: 651000
workflow_history:
  - at: '2026-12-16T02:28:31Z'
    status: To Do
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The browser server checks task list filters (priority, exclude-status, parent) in its own code in src/server/project.ts (handleListTasks), with messages that differ from the CLI's. Search filters go through a second parser, normalizeSearchFilters in src/core/search-filters.ts, which also has its own messages and no 'all' label matching. BACK-1053 made the CLI's project and workspace-root lists share one query module, src/core/project-list-queries.ts. Project rule: the CLI, terminal UI and browser share core functions, and adapters only translate. Found in the review of BACK-1053.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The browser server's task list and search routes check and run their filters through src/core/project-list-queries.ts.
- [ ] #2 A filter value the CLI refuses is refused by the browser server with the CLI's message.
- [ ] #3 For one project, the same filters return the same tasks in the browser server as in the CLI, label matching included.
- [ ] #4 No second parser for these filters remains.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 bun run check:types passes when TypeScript touched
- [ ] #2 bun run check . passes when formatting/linting touched
- [ ] #3 bun test (or scoped test) passes
<!-- DOD:END -->
