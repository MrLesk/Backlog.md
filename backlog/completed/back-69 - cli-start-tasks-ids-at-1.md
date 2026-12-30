---
id: BACK-69
title: 'CLI: start tasks IDs at 1'
status: Done
assignee:
  - '@codex'
created_date: '2025-06-15'
updated_date: '2025-06-15'
labels: []
dependencies: []
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Ensure the CLI starts numbering tasks from **1** rather than **0** when a new
project is initialized. Currently, the ID generator returns `task-0` for the
first task which can be confusing.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 `generateNextId()` returns `task-1` when no tasks exist
- [x] #2 `backlog init` followed by `backlog task create` produces a file named
  `task-1 - <title>.md`
- [x] #3 Unit test verifies ID generation starts at 1
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
The task ID generation was already correctly implemented to start at 1. The `generateNextId()` function in `src/cli.ts` initializes the maximum ID to 0 and returns `task-${max + 1}`, ensuring the first task gets ID `task-1`.
<!-- SECTION:NOTES:END -->