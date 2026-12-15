---
id: BACK-1047
title: Ask for the task prefix on the setup screen's main card
status: To Do
assignee: []
created_date: '2026-12-15T22:23:41Z'
labels: []
dependencies: []
references:
  - src/web/components/InitializationScreen.tsx
  - src/web/components/InitializationAdvancedSettings.tsx
type: enhancement
ordinal: 626000
workflow_history:
  - at: '2026-12-15T22:23:42Z'
    status: To Do
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The browser setup screen asks only for a project name and hides the task prefix in collapsed Advanced Settings, although the prefix cannot be changed after setup and the terminal init asks it in its main flow. Also, choosing a custom folder switches the config location to backlog.config.yml, and choosing a standard folder again does not switch it back.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The setup screen shows the task prefix field next to Project Name without opening Advanced Settings
- [ ] #2 The prefix field keeps its letters-only input, its line about reserved words and permanence, and the server's validation
- [ ] #3 After choosing Custom and then a standard folder, the config location returns to the choice made before Custom
- [ ] #4 The default prefix stays task when the field is left empty
- [ ] #5 A test covers the visible prefix field and the config location after leaving Custom
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 bun run check:types passes when TypeScript touched
- [ ] #2 bun run check . passes when formatting/linting touched
- [ ] #3 bun test (or scoped test) passes
<!-- DOD:END -->
