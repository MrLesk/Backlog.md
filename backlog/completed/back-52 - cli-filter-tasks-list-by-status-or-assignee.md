---
id: BACK-52
title: 'CLI: Filter tasks list by status or assignee'
status: Done
assignee:
  - '@codex'
created_date: '2025-06-13'
updated_date: '2025-06-13'
labels: []
dependencies: []
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Add filtering options to task list command
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 `backlog task list --status "To Do"` filters by status
- [x] #2 `backlog task list --assignee user` filters by assignee
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Added filtering options to `backlog task list` command in `src/cli.ts:253-268`:
- `--status <status>`: Filters tasks by exact status match
- `--assignee <assignee>`: Filters tasks by assignee (checks if user is in assignee array)

Both filters can be used together. Works with `--plain` and interactive UI modes.

Tests added in `src/test/cli.test.ts:265-339` verify both filtering options.
<!-- SECTION:NOTES:END -->
