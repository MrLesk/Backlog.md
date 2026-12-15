---
id: BACK-1065
title: >-
  Take the default project name from one core rule in init, board export and the
  browser setup screen
status: To Do
assignee: []
created_date: '2026-12-15T22:57:25Z'
labels: []
dependencies:
  - BACK-1024
references:
  - src/cli.ts
  - src/web/components/InitializationScreen.tsx
type: enhancement
ordinal: 644000
workflow_history:
  - at: '2026-12-15T22:57:30Z'
    status: To Do
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
backlog init offers the folder name, or the existing name when init runs again, as the default project name (BACK-1024). The browser setup screen offers the same folder name but works it out itself, and board export applies the same name-or-folder rule a third time. Init runs through one core for the CLI, the prompts and the browser (decision of 2026-12-02), so the default belongs there too. The browser part edits a file that the web motion work in progress (BACK-920) is changing, so start after that lands.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 One core function returns the default project name for a folder: the existing project name when the folder already has a project, otherwise the folder name.
- [ ] #2 backlog init, board export and the browser setup screen use that function; the browser receives the value from the server instead of working it out.
- [ ] #3 The default each of them shows is unchanged.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 bun run check:types passes when TypeScript touched
- [ ] #2 bun run check . passes when formatting/linting touched
- [ ] #3 bun test (or scoped test) passes
<!-- DOD:END -->
