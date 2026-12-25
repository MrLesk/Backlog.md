---
id: BACK-922
title: >-
  Include root and parent tasks in workspace totals and open root tasks in the
  browser
status: Done
assignee:
  - '@codex'
created_date: '2026-12-11T21:28:18Z'
updated_date: '2026-12-11T21:36:30Z'
labels: []
dependencies: []
references:
  - src/ui/superproject-overview-model.ts
  - src/web/components/WorkspacePage.tsx
  - src/server/index.ts
  - src/web/contexts/WorkspaceContext.tsx
modified_files:
  - src/test/workspace-list.test.ts
  - src/test/server-workspace-records.test.ts
  - src/test/web-workspace-overview.test.tsx
  - src/ui/superproject-overview-model.ts
  - src/web/lib/workspace.ts
  - src/server/project.ts
  - src/server/index.ts
  - src/web/contexts/WorkspaceContext.tsx
  - src/web/components/WorkspaceNavigation.tsx
  - src/web/components/WorkspacePage.tsx
  - src/web/components/WorkspaceOverview.tsx
  - src/web/components/SuperprojectTasksView.tsx
type: bug
ordinal: 502000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Workspace users lose track of work filed in the workspace itself. The command line counts all 13 open tasks in a three-level workspace, but the terminal counts 10 and the browser lists 12. Opening the root task from Waiting for you fails because the browser cannot find its project.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Terminal Overview counts the current project and all its descendants once, including work held at intermediate levels, and keeps repository counts separate.
- [x] #2 Browser All Tasks and its navigation count cover the same tasks as the CLI at the workspace root and within a nested project.
- [x] #3 A task owned by the workspace root opens from Waiting for you, All Tasks and a direct link with the correct project and question. A same-ID child task still opens in its own project.
- [x] #4 Regression tests and a three-level workspace check demonstrate the totals and task links.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Extend the existing nested workspace and browser tests with root and intermediate tasks, including two owners of the same ID. Reproduce the count and link failures.
2. Sum the project snapshots already loaded by Overview. Use the same browser project subscription and task handling for the configured root as for a child. Keep the workspace documents and decisions separate, and map the root ID to a URL segment that browsers preserve.
3. Run focused server, terminal and browser tests plus type and lint checks. Verify root and nested counts, question links and a fresh page load in an isolated copy of the playground.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Reproduced missing root and intermediate totals, a failed direct link and an omitted browser row before the fix. Removed the separate root fetch. The browser now uses the same project subscription and task editor for the root and children. Verified a live root status change in a disposable copy.

Verified the compiled CLI and terminal against a three-level workspace. The root has 13 open and 5 done across 5 leaf repositories. Nested scopes have 7 and 4 open. The browser shows 5 of 18 completed at the root and 2 of 9 in the first nested scope. Opened the root question through Waiting for you, All Tasks and a direct link. Marking it done changed the open count from 13 to 12 without a reload, and restoring it brought the count back to 13. The child counts stayed unchanged.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Workspace totals include tasks at every level exactly once. Root tasks use the normal project editor and a reserved @root URL segment because browsers remove a lone dot from the path. Shared documents and decisions keep their own routes. Type and Biome checks, a compiled build and 60 focused tests passed, including repeated task IDs across projects.
<!-- SECTION:FINAL_SUMMARY:END -->
