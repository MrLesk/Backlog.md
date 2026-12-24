---
type: C4 Component
title: Terminal board
status: stable
groma:
  id: terminal-board
  parent: backlog-cli
  code:
    - scanner: typescript
      file: src/ui/board.ts
    - scanner: typescript
      file: src/board.ts
    - scanner: typescript
      file: src/readme.ts
      symbol: updateReadmeWithBoard
    - scanner: typescript
      file: src/ui/components/board-column.ts
  technology: neo-neo-bblessed
description: Kanban board in the terminal, plus its Markdown export
---

The Kanban tab, which `backlog board` opens directly: status columns, optional milestone grouping, filters, multi-select moves and a task popup that stays in sync with file changes. The board creates tasks through the task composer. The same column grouping produces `backlog board export`, a Markdown board written to a file or into the README.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/ui/board.ts](../../../../../../src/ui/board.ts) | [src/core/backlog.ts](../../../../../../src/core/backlog.ts) | Moves and edits tasks | In-process call |
| [src/ui/board.ts](../../../../../../src/ui/board.ts) | [src/ui/components/task-composer.ts](../../../../../../src/ui/components/task-composer.ts) | Opens the composer | In-process call |
| [src/ui/board.ts](../../../../../../src/ui/board.ts) | [src/ui/tui.ts](../../../../../../src/ui/tui.ts) | Creates the screen | In-process call |
| [src/ui/board.ts](../../../../../../src/ui/board.ts) | [src/ui/app-shell.ts](../../../../../../src/ui/app-shell.ts) | Reports selection and filters | Callback |
| [src/ui/board.ts](../../../../../../src/ui/board.ts) | [src/ui/task-viewer-with-search.ts](../../../../../../src/ui/task-viewer-with-search.ts) | Opens the task popup | In-process call |
| [src/ui/board.ts](../../../../../../src/ui/board.ts) | [src/utils/task-search.ts](../../../../../../src/utils/task-search.ts) | Filters tasks | In-process call |
| [src/ui/board.ts](../../../../../../src/ui/board.ts) | [src/ui/components/task-flow.ts](../../../../../../src/ui/components/task-flow.ts) | Opens dependency steps | In-process call |
| [src/ui/board.ts](../../../../../../src/ui/board.ts) | [src/ui/components/task-architecture.ts](../../../../../../src/ui/components/task-architecture.ts) | Opens touched map parts | In-process call |

## Derived relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/ui/board.ts](../../../../../../src/ui/board.ts) | [src/ui/app-shell.ts](../../../../../../src/ui/app-shell.ts) | Invokes supplied callbacks: createTask, onFilterChange, onQuit, onTaskSelect, subscribeUpdates | typescript |
