---
type: C4 Component
title: Cross-branch loading
status: stable
groma:
  id: cross-branch-loading
  parent: backlog-cli
  code:
    - scanner: typescript
      file: src/core/task-loader.ts
    - scanner: typescript
      file: src/git/record-reader.ts
    - scanner: typescript
      file: src/core/record-history.ts
    - scanner: typescript
      file: src/core/task-fields.ts
description: Combines the copies of a task from branches, remotes and linked worktrees
---

Lets every interface show work that is still on another branch. It reads the task files that differ on local and remote branches changed within activeBranchDays and in linked worktrees, and follows their history in Git. For each field of a task the newest change wins, so a new status on one branch and a new label on another both show. The combined task is only for reading: a save always goes to the file in the working copy. It is skipped when the project has no Git. When checkActiveBranches is off, only a few saves use it to check other branches: an assignment, a new dependency, a move of a task with dependencies to drafts or back, a replaced decision and an adopted document.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/core/task-loader.ts](../../../../../../src/core/task-loader.ts) | [src/git/operations.ts](../../../../../../src/git/operations.ts) | Reads other branches | In-process call |
| [src/core/task-loader.ts](../../../../../../src/core/task-loader.ts) | [src/markdown/parser.ts](../../../../../../src/markdown/parser.ts) | Parses branch copies | In-process call |
