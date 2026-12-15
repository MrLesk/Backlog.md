---
id: BACK-1024
title: Offer the folder name as the default project name in backlog init
status: To Do
assignee: []
created_date: '2026-12-15T21:52:40Z'
labels: []
dependencies: []
references:
  - src/cli.ts
type: enhancement
ordinal: 603000
workflow_history:
  - at: '2026-12-15T21:52:41Z'
    status: To Do
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
`backlog init` without a name asks "Project name:" with an empty field and refuses an empty answer. The web initialization screen fills in the folder name, which is what most people would type. The two setup paths should start from the same default, and the terminal prompt already shows a default when a project is initialized again.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 In a terminal, `backlog init` without a name shows the current folder's name as the default project name.
- [ ] #2 Pressing Enter at that prompt creates the project with the folder name.
- [ ] #3 A typed name replaces the default.
- [ ] #4 Running init again in an initialized project still offers the existing project name.
- [ ] #5 Without an interactive terminal, `backlog init` without a name still fails with the message that asks for a name.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 bun run check:types passes when TypeScript touched
- [ ] #2 bun run check . passes when formatting/linting touched
- [ ] #3 bun test (or scoped test) passes
<!-- DOD:END -->
