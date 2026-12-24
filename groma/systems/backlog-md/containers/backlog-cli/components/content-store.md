---
type: C4 Component
title: Content store
status: stable
groma:
  id: content-store
  parent: backlog-cli
  code:
    - scanner: typescript
      file: src/core/content-store.ts
    - scanner: typescript
      file: src/utils/config-watcher.ts
    - scanner: typescript
      file: src/utils/task-watcher.ts
  technology: fs.watch
description: In-memory snapshot of tasks, docs and decisions, kept fresh by file watchers
---

Loads the project's tasks, documents and decisions once, then watches the backlog folder and the config file. Long-running processes therefore see edits made anywhere else, whether by another CLI process, an agent or a text editor. Subscribers such as the web server, search and the terminal app are told about each change. It keeps two files that claim the same ID apart instead of letting one hide the other.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/core/content-store.ts](../../../../../../src/core/content-store.ts) | [src/file-system/operations.ts](../../../../../../src/file-system/operations.ts) | Loads records | In-process call |
| [src/core/content-store.ts](../../../../../../src/core/content-store.ts) | [backlog/ folder](../../../../../externals/backlog-folder.md "backlog-folder") | Watches for changes | fs.watch |
| [src/core/content-store.ts](../../../../../../src/core/content-store.ts) | [src/markdown/parser.ts](../../../../../../src/markdown/parser.ts) | Parses changed files | In-process call |
| [src/core/content-store.ts](../../../../../../src/core/content-store.ts) | [src/server/project.ts](../../../../../../src/server/project.ts) | Reports file changes | Event callback |
| [src/utils/task-watcher.ts](../../../../../../src/utils/task-watcher.ts) | [src/ui/app-shell.ts](../../../../../../src/ui/app-shell.ts) | Reports changed tasks | Callback |

## Derived relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/utils/config-watcher.ts](../../../../../../src/utils/config-watcher.ts) | [src/file-system/watch-project-records.ts](../../../../../../src/file-system/watch-project-records.ts) | Invokes supplied callback: onConfigChanged | typescript |
