---
id: BACK-1053
title: Give task filters at a workspace root the same results as in each project
status: To Do
assignee: []
created_date: '2026-12-15T22:23:51Z'
labels: []
dependencies:
  - BACK-1004
references:
  - src/core/superproject-queries.ts
  - src/cli.ts
type: bug
ordinal: 632000
workflow_history:
  - at: '2026-12-15T22:23:53Z'
    status: To Do
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
At a workspace root, `task list` filters through its own implementation instead of each project's list query, and the results differ. In the review playground, `--assignee sam` finds 6 tasks at the root and none in the project, `-m spring` finds none at the root and 5 in the project, and `--priority bogus` exits 0 at the root but fails in a project. People and agents get wrong lists without any warning. No logic may differ between scopes: the workspace list should run each project's own query and merge the results.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Every `task list` filter at a workspace root returns, for each project, exactly the tasks the same filter returns inside that project.
- [ ] #2 An invalid filter value fails at a workspace root with the same message and exit code as in a project.
- [ ] #3 Filters of `draft list` and `search` at a workspace root also use each project's own query.
- [ ] #4 Rows keep their project labels, order and format in plain and JSON output.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 bun run check:types passes when TypeScript touched
- [ ] #2 bun run check . passes when formatting/linting touched
- [ ] #3 bun test (or scoped test) passes
<!-- DOD:END -->
