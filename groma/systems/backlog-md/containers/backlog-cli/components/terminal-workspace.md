---
type: C4 Component
title: Terminal workspace views
status: stable
groma:
  id: terminal-workspace
  parent: backlog-cli
  code:
    - scanner: typescript
      file: src/ui/superproject-tui.ts
    - scanner: typescript
      file: src/ui/views/workspace-board-view.ts
      symbol: mountWorkspaceBoardTab
    - scanner: typescript
      file: src/ui/views/workspace-board-cards.ts
    - scanner: typescript
      file: src/ui/views/workspace-board-columns.ts
  technology: neo-neo-bblessed
description: Task list, search and board across all projects of a workspace
---

At a workspace root, `backlog task list` and `backlog search` open lists with the records of every project and a project filter. The Kanban tab of a workspace shows the tasks of all projects in shared columns, grouped by project. These views only read; opening a task switches to its own project, where it can be changed. They refresh when files or branches of a project change.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/ui/superproject-tui.ts](../../../../../../src/ui/superproject-tui.ts) | [src/core/superproject-queries.ts](../../../../../../src/core/superproject-queries.ts) | Reads every project's records | In-process call |
| [src/ui/superproject-tui.ts](../../../../../../src/ui/superproject-tui.ts) | [src/core/workspace-watch.ts](../../../../../../src/core/workspace-watch.ts) | Watches all projects | In-process call |
| [src/ui/views/workspace-board-view.ts](../../../../../../src/ui/views/workspace-board-view.ts) | [src/core/workspace-board.ts](../../../../../../src/core/workspace-board.ts) | Builds shared columns | In-process call |

## Derived relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/ui/views/workspace-board-view.ts](../../../../../../src/ui/views/workspace-board-view.ts) | [src/ui/app-shell.ts](../../../../../../src/ui/app-shell.ts) | Invokes supplied callback: onMilestoneModeChange | typescript |
