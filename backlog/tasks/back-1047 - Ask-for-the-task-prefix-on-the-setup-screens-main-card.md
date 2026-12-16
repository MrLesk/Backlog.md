---
id: BACK-1047
title: Ask for the task prefix on the setup screen's main card
status: Done
assignee:
  - '@codex'
created_date: '2026-12-15T22:23:41Z'
updated_date: '2026-12-16T07:32:27Z'
field_updated_at:
  status: '2026-12-16T07:32:27.580Z'
  assignee: '2026-12-16T07:31:35.030Z'
  content: '2026-12-16T07:32:27.580Z'
labels: []
dependencies: []
references:
  - src/web/components/InitializationScreen.tsx
  - src/web/components/InitializationAdvancedSettings.tsx
modified_files:
  - src/test/web-groma-architecture.test.tsx
  - src/web/components/InitializationAdvancedSettings.tsx
  - src/web/components/InitializationScreen.tsx
type: enhancement
ordinal: 626000
workflow_history:
  - at: '2026-12-15T22:23:42Z'
    status: To Do
  - at: '2026-12-16T07:31:35Z'
    from: To Do
    status: In Progress
  - at: '2026-12-16T07:32:27Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3, 4, 5], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The browser setup screen asks only for a project name and hides the task prefix in collapsed Advanced Settings, although the prefix cannot be changed after setup and the terminal init asks it in its main flow. Also, choosing a custom folder switches the config location to backlog.config.yml, and choosing a standard folder again does not switch it back.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The setup screen shows the task prefix field next to Project Name without opening Advanced Settings
- [x] #2 The prefix field keeps its letters-only input, its line about reserved words and permanence, and the server's validation
- [x] #3 After choosing Custom and then a standard folder, the config location returns to the choice made before Custom
- [x] #4 The default prefix stays task when the field is left empty
- [x] #5 A test covers the visible prefix field and the config location after leaving Custom
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Show the existing prefix field beside the project name. Use root config for Custom only while selected, keeping the previous standard choice.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
The main setup card exposes the existing letters-only prefix and its warning. Custom temporarily uses the root without overwriting the standard choice. The regression failed before the change, then passed with the setup and server checks, types and Biome.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
The main setup card exposes the existing letters-only prefix and its warning. Custom temporarily uses the root without overwriting the standard choice. The regression failed before the change, then passed with the setup and server checks, types and Biome.
<!-- SECTION:FINAL_SUMMARY:END -->
