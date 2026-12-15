---
id: BACK-1006
title: >-
  Print the same task, draft and search rows in a workspace list as in a project
  list
status: To Do
assignee: []
created_date: '2026-12-15T21:52:21Z'
labels: []
dependencies:
  - BACK-1005
references:
  - src/commands/subproject-read.ts
type: bug
ordinal: 585000
workflow_history:
  - at: '2026-12-15T21:52:23Z'
    status: To Do
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
A person or agent reading `backlog task list --plain` at a workspace root sees less than in a project. The workspace row has no task type and no acceptance-criteria progress, and the workspace search row has no priority and no relevance score, although the project rows show them. The rows are written twice, once for each level, so they drift apart. The workspace row should be the project row with the project in front.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A task row in a workspace `task list --plain` shows the same facts as the project's flat row (priority, type, ID, title, status, acceptance-criteria progress) after the project tag.
- [ ] #2 A workspace `search --plain` row shows the same facts as the project row, including the score, after the project tag and the record type.
- [ ] #3 A workspace `draft list --plain` row shows the same facts as the project row after the project tag.
- [ ] #4 Paging footers, `--count` and the empty-list messages keep working at a workspace root.
- [ ] #5 Project-level plain output is unchanged.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 bun run check:types passes when TypeScript touched
- [ ] #2 bun run check . passes when formatting/linting touched
- [ ] #3 bun test (or scoped test) passes
<!-- DOD:END -->
