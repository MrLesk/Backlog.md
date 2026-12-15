---
id: BACK-1056
title: Warn about duplicate task IDs in task list and search at a workspace root
status: To Do
assignee: []
created_date: '2026-12-15T22:31:15Z'
labels: []
dependencies: []
references:
  - src/cli.ts
  - src/utils/duplicate-detection.ts
type: bug
ordinal: 635000
workflow_history:
  - at: '2026-12-15T22:31:16Z'
    status: To Do
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Inside a project, `task list` and `search` print a warning and exit with an error while duplicate task IDs exist, and the warning text says so. At a workspace root both commands return before that check and exit 0, so a duplicate in a mounted project shows only when someone runs a command inside that project. People and agents who work from the root never learn that two files share an ID.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 At a workspace root, `task list` and `search` print the duplicate-ID warning for every project that holds duplicates, naming the project.
- [ ] #2 They then exit with the same error code as inside that project, with JSON and plain output unchanged otherwise.
- [ ] #3 A workspace without duplicates prints no warning and exits 0, as today.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 bun run check:types passes when TypeScript touched
- [ ] #2 bun run check . passes when formatting/linting touched
- [ ] #3 bun test (or scoped test) passes
<!-- DOD:END -->
