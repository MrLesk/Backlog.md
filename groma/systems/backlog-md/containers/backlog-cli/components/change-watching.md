---
type: C4 Component
title: Change watching
status: stable
groma:
  id: change-watching
  parent: backlog-cli
  code:
    - scanner: typescript
      file: src/core/workspace-watch.ts
    - scanner: typescript
      file: src/file-system/watch-project-records.ts
    - scanner: typescript
      file: src/git/branch-watch.ts
      symbol: BranchWatch
    - scanner: typescript
      file: src/git/refresh.ts
  technology: fs.watch, git CLI
description: Tells long-running views when project files or Git branches change
---

The workspace Overview, lists and board stay open while other programs edit the projects. This part watches each project's record folders and config file, and checks in the background whether branches or linked worktrees changed. It only reports that something changed; the view then reads the data again. Background fetches from origin run at most once a minute, shared by all checkouts of the same repository. JSON watch streams and the embedded Groma map use it too.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/file-system/watch-project-records.ts](../../../../../../src/file-system/watch-project-records.ts) | [backlog/ folder](../../../../../externals/backlog-folder.md "backlog-folder") | Watches record folders | fs.watch |
| [src/git/branch-watch.ts](../../../../../../src/git/branch-watch.ts) | [src/git/record-reader.ts](../../../../../../src/git/record-reader.ts) | Reads branch tips | In-process call |
| [src/core/workspace-watch.ts](../../../../../../src/core/workspace-watch.ts) | [src/file-system/workspace.ts](../../../../../../src/file-system/workspace.ts) | Finds workspace projects | In-process call |
