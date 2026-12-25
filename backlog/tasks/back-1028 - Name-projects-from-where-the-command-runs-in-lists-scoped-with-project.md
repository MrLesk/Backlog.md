---
id: BACK-1028
title: Name projects from where the command runs in lists scoped with --project
status: Done
assignee:
  - '@codex'
created_date: '2026-12-15T22:23:08Z'
updated_date: '2026-12-16T07:38:38Z'
field_updated_at:
  status: '2026-12-16T07:38:38.968Z'
  assignee: '2026-12-16T07:34:38.483Z'
  content: '2026-12-16T07:38:38.968Z'
labels: []
dependencies:
  - BACK-1026
  - BACK-1009
references:
  - src/cli.ts
  - src/commands/subproject-read.ts
modified_files:
  - src/cli.ts
  - src/commands/subproject-read.ts
  - src/commands/task-flow.ts
  - src/core/superproject-queries.ts
  - src/server/index.ts
  - src/test/workspace-list.test.ts
  - src/ui/superproject-tui.ts
type: bug
ordinal: 607000
workflow_history:
  - at: '2026-12-15T22:23:10Z'
    status: To Do
  - at: '2026-12-16T07:34:38Z'
    from: To Do
    status: In Progress
  - at: '2026-12-16T07:38:38Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3, 4, 5, 6], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
backlog --project commerce task list --plain tags commerce's own task [root], and its JSON says project '.'. In deeper workspaces the child tags are relative to the selected project, so --project refuses a tag the list itself printed. Search, document and decision lists, task flow and the 'exists in multiple projects' message have the same defect. A row should name its project the same way whether or not the list was scoped.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 With --project <parent>, plain task list, draft list, doc list, decision list and search tag the parent's own records with the parent's key.
- [x] #2 Rows of nested projects carry the same tag the unscoped list prints for them.
- [x] #3 Every tag a scoped list prints is accepted by --project from the folder where the list ran.
- [x] #4 JSON from the same commands and from task flow reports the same project values as the plain output.
- [x] #5 The 'exists in multiple projects' message names projects by selectors that work from where the command ran.
- [x] #6 Unscoped lists, and lists run inside the parent's own folder, are unchanged.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Complete the recovered workspace read model. Use caller-relative IDs and full paths for CLI rows, task flow, diagnostics and selectors. Keep the scope root explicit for internal consumers.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Scoped lists, JSON and task flow now keep the names used at the calling workspace. The terminal retains its local project key without reading the tree again. This project enforces unique project IDs. Workspace and server tests (31), types and Biome pass.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Scoped lists, JSON and task flow now keep the names used at the calling workspace. The terminal retains its local project key without reading the tree again. This project enforces unique project IDs. Workspace and server tests (31), types and Biome pass.
<!-- SECTION:FINAL_SUMMARY:END -->
