---
id: BACK-1065
title: >-
  Take the default project name from one core rule in init, board export and the
  browser setup screen
status: Done
assignee:
  - '@codex'
created_date: '2026-12-15T22:57:25Z'
updated_date: '2026-12-16T07:31:15Z'
field_updated_at:
  status: '2026-12-16T07:31:15.195Z'
  assignee: '2026-12-16T07:30:32.787Z'
  content: '2026-12-16T07:31:15.195Z'
labels: []
dependencies:
  - BACK-1024
references:
  - src/cli.ts
  - src/web/components/InitializationScreen.tsx
modified_files:
  - src/test/server-init.test.ts
  - src/core/init.ts
  - src/cli.ts
  - src/server/project.ts
  - src/web/lib/api.ts
  - src/web/components/InitializationScreen.tsx
type: enhancement
ordinal: 644000
workflow_history:
  - at: '2026-12-15T22:57:30Z'
    status: To Do
  - at: '2026-12-16T07:30:32Z'
    from: To Do
    status: In Progress
  - at: '2026-12-16T07:31:15Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
backlog init offers the folder name, or the existing name when init runs again, as the default project name (BACK-1024). The browser setup screen offers the same folder name but works it out itself, and board export applies the same name-or-folder rule a third time. Init runs through one core for the CLI, the prompts and the browser (decision of 2026-12-02), so the default belongs there too. The browser part edits a file that the web motion work in progress (BACK-920) is changing, so start after that lands.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 One core function returns the default project name for a folder: the existing project name when the folder already has a project, otherwise the folder name.
- [x] #2 backlog init, board export and the browser setup screen use that function; the browser receives the value from the server instead of working it out.
- [x] #3 The default each of them shows is unchanged.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Use the configured name or folder basename in core init. Return that value from the status endpoint to setup and use it in CLI init and board export.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Core now supplies the default project name to init, board export and the browser. The status test failed before the change, then passed for a new folder and a named project. All 78 focused tests, types and Biome pass.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Core now supplies the default project name to init, board export and the browser. The status test failed before the change, then passed for a new folder and a named project. All 78 focused tests, types and Biome pass.
<!-- SECTION:FINAL_SUMMARY:END -->
