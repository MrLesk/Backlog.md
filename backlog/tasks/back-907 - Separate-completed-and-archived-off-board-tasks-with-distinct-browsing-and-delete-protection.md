---
id: BACK-907
title: >-
  Separate completed and archived off-board tasks with distinct browsing and
  delete protection
status: Done
assignee:
  - '@antigravity'
created_date: '2026-12-09T20:50:49Z'
updated_date: '2026-12-09T21:07:15Z'
labels: []
dependencies: []
references:
  - src/constants/index.ts
  - src/file-system/operations.ts
  - src/core/backlog.ts
  - src/core/task-loader.ts
  - src/core/task-identity-index.ts
  - src/core/superproject-queries.ts
  - src/cli.ts
  - src/commands/subproject-read.ts
  - src/server/project.ts
  - src/web/lib/api.ts
  - src/web/lib/task-filters.ts
  - src/web/components/TasksPage.tsx
  - src/web/components/TaskDetails.tsx
modified_files:
  - src/constants/index.ts
  - src/file-system/operations.ts
  - src/core/task-loader.ts
  - src/core/task-identity-index.ts
  - src/core/backlog.ts
  - src/core/superproject-queries.ts
  - src/commands/subproject-read.ts
  - src/cli.ts
  - src/server/project.ts
  - src/web/lib/api.ts
  - src/web/components/TasksPage.tsx
  - src/web/components/TaskDetails.tsx
  - src/guidelines/cli-instructions/records.md
  - src/guidelines/human-instructions/authoring.md
  - CLI-INSTRUCTIONS.md
  - src/test/archived-task-folders.test.ts
  - src/test/cli-task-state.test.ts
  - src/test/cli-task-delete.test.ts
  - src/test/cli-guidance.test.ts
  - src/test/server-cleanup-endpoint.test.ts
  - src/test/web-tasks-page.test.tsx
priority: high
type: feature
ordinal: 487000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Archiving finished tasks into backlog/archive/tasks/ alongside unfinished parked or cancelled tasks drowns parked tasks in hundreds of Done records, causing users to delete valuable completed project history just to clean up their archive, while ignoring backlog/completed/ hides 585 finished records from dependency resolution, milestones, ID reservation, and statistics. Keep archive and cleanup as the single off-board verbs while automatically routing terminal-status tasks to backlog/completed/ and unfinished tasks to backlog/archive/tasks/, exposing distinct --completed vs --archived browsing filters, and guarding completed history against accidental deletion without --force.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Core and FileSystem route terminal-status off-board moves (backlog task archive, backlog cleanup, TUI, and Web) to backlog/completed/ and unfinished off-board moves to backlog/archive/tasks/, reading both directories for ID reservation, lookups, dependencies, milestones, search, duplicate repair, and cross-branch indexing
- [x] #2 backlog task list (and workspace task list) supports --completed (listing backlog/completed/) separately from --archived (listing backlog/archive/tasks/), and Web Tasks supports filtering Active, Completed, and Archived tasks
- [x] #3 backlog task delete refuses to delete a completed record in backlog/completed/ unless --force is passed (and Web/TUI warn explicitly when deleting a completed record), while backlog task restore and backlog task view work seamlessly across both folders
- [x] #4 Shipped instructions (records.md, authoring.md, CLI-INSTRUCTIONS.md) and CLI help document completed/ vs archive/tasks/ routing, --completed/--archived browsing, and --force delete protection, and this repository 170 Done files in backlog/archive/tasks/ are moved to backlog/completed/
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Add DEFAULT_DIRECTORIES.COMPLETED ("completed"), FileSystem.completedTasksDir / getCompletedTasksDir(), scoped listArchivedTasks("all" | "completed" | "archived"), and include completed/ alongside archive/tasks/ in getArchivedTaskDirs(), task-loader STATE_DIRECTORIES, TaskIdentityIndex path normalization, and cross-branch worktree scanning.
2. Route Core.archiveTaskFile by isTerminalStatus(task.status, statuses) so finished tasks move to backlog/completed/ and unfinished tasks move to backlog/archive/tasks/, and guard Core.deleteTask against deleting records inside backlog/completed/ unless options.force is true.
3. Add --completed and --archived flags to backlog task list (single-project and workspace subproject-read) and --force to backlog task delete, printing destination folder on archive.
4. Add GET /api/tasks?state=completed|archived and DELETE /api/tasks/:id?force=true on the server, wire Active / Completed / Archived state filtering on Web TasksPage, and require explicit completed-history confirmation on Web/TUI delete.
5. Update shipped instructions (records.md, authoring.md, CLI-INSTRUCTIONS.md), move this repo 170 Done files from backlog/archive/tasks/ into backlog/completed/, and update/add unit, CLI, server, and Web tests.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Verified 0 type errors across all 18 touched files, Biome check clean, backlog doctor clean across all 907 repo records (755 completed, 54 archived, 98 active), and 205/205 passing tests across 11 unit, CLI, server, and Web DOM test suites.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Separated completed and archived off-board tasks while preserving archive and cleanup as the single off-board verbs: terminal-status tasks now move to backlog/completed/ and unfinished tasks move to backlog/archive/tasks/; both folders participate in read-only lookups, ID reservation, dependency resolution, milestones, duplicate repair, and cross-branch indexing; CLI and workspace task list support --completed vs --archived and Web TasksPage provides Active, Completed, and Archived state tabs; deleting records in backlog/completed/ requires --force (with explicit completed-history confirmation on Web); updated shipped instructions and migrated 170 Done records from backlog/archive/tasks/ into backlog/completed/.
<!-- SECTION:FINAL_SUMMARY:END -->
