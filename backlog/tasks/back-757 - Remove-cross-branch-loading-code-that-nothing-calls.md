---
id: BACK-757
title: Remove cross-branch loading code that nothing calls
status: Done
assignee:
  - '@antigravity'
created_date: '2026-10-11T20:02:00Z'
updated_date: '2026-12-08T18:44:18Z'
labels: []
dependencies:
  - BACK-719
references:
  - src/core/cross-branch-tasks.ts
  - src/git/operations.ts
  - src/ui/view-switcher.ts
modified_files:
  - src/test/filesystem.test.ts
priority: low
type: chore
ordinal: 375000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Several pieces of the cross-branch loading code have no production caller, and one of them still costs time at run time. `getLatestTaskStatesForIds` and `filterTasksByLatestState` in `src/core/cross-branch-tasks.ts` are an older implementation of branch state resolution that only tests import. `listRemoteBranches`, `listRecentRemoteBranches`, `listLocalBranches` and `getFileLastModifiedBranch` in `src/git/operations.ts` appear to be reachable only from tests or through an option that no caller sets. The filter block inside `FileSystem.listTasks` appears to have no caller that passes a filter, and the status filter in `ContentStore.getTasks` duplicates the shared task filter. In the terminal UI, `BackgroundLoader` in `src/ui/view-switcher.ts` starts a full cross-branch load, including a remote fetch, from the task list view, and no code appears to read its result. This list comes from reading the code on 2026-10-11, so each item needs confirming before it is removed.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Each listed item is either removed or kept with a recorded reason that names its production caller.
- [x] #2 The terminal task list no longer starts a cross-branch load or a remote fetch whose result is unused.
- [x] #3 Apart from the previous point, no CLI, MCP, web or TUI output changes.
- [x] #4 Tests that exercised only removed code are removed, and no other test needs changing to pass.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bunx tsc --noEmit passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Audit every listed cross-branch, git, FileSystem.listTasks, ContentStore.getTasks, and TUI BackgroundLoader item for production callers.
2. Remove confirmed dead code and tests that exercise only removed code, recording production callers for any retained item.
3. Run typecheck, Biome check, and test suite.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Confirmed production callers for every listed item: removed src/core/cross-branch-tasks.ts (moving TaskDirectoryType to src/core/task-identity-index.ts), removed uncalled listRemoteBranches, listRecentRemoteBranches, listLocalBranches, and getFileLastModifiedBranch from src/git/operations.ts (and dead includeBranchMeta param from Core.listTasksWithMetadata), removed uncalled filter param from FileSystem.listTasks, replaced duplicated filter block in ContentStore.getTasks with shared applyTaskFilters (retaining ContentStore.getTasks(filter) for its production caller Core.moveTasksToColumn in src/core/backlog.ts), and removed BackgroundLoader from src/ui/view-switcher.ts so the TUI task list no longer triggers an unused cross-branch load or remote fetch.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Removed dead cross-branch module src/core/cross-branch-tasks.ts, uncalled Git branch enumeration helpers (listRemoteBranches, listRecentRemoteBranches, listLocalBranches, getFileLastModifiedBranch), the unused FileSystem.listTasks filter block, duplicate filtering in ContentStore.getTasks (now delegating to shared applyTaskFilters for Core.moveTasksToColumn), and TUI BackgroundLoader in src/ui/view-switcher.ts, along with tests that exercised only removed dead code.
<!-- SECTION:FINAL_SUMMARY:END -->
