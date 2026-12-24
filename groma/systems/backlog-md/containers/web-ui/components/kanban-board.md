---
type: C4 Component
title: Kanban board
status: stable
groma:
  id: kanban-board
  parent: web-ui
  code:
    - scanner: react
      file: src/web/components/Board.tsx
    - scanner: typescript
      file: src/web/components/Board.tsx
      symbol: Board
    - scanner: react
      file: src/web/components/TaskColumn.tsx
    - scanner: typescript
      file: src/web/components/TaskColumn.tsx
      symbol: TaskColumn
    - scanner: react
      file: src/web/components/TaskCard.tsx
    - scanner: typescript
      file: src/web/components/TaskCard.tsx
      symbol: TaskCard
    - scanner: react
      file: src/web/components/BoardLoadingSkeleton.tsx
    - scanner: typescript
      file: src/web/components/BoardLoadingSkeleton.tsx
      symbol: BoardLoadingSkeleton
    - scanner: typescript
      file: src/web/lib/lanes.ts
    - scanner: react
      file: src/web/components/BoardColumn.tsx
    - scanner: typescript
      file: src/web/components/BoardColumn.tsx
    - scanner: react
      file: src/web/components/ColumnQuickAdd.tsx
    - scanner: typescript
      file: src/web/components/ColumnQuickAdd.tsx
      symbol: ColumnQuickAdd
    - scanner: typescript
      file: src/web/lib/use-milestone-lanes.ts
      symbol: useMilestoneLanes
description: Drag-and-drop board with status columns and milestone lanes
---

The Board layout of the Tasks page: a column per status and optional milestone lanes. People drag one card or a selection to another column, lane or position, and add a task directly in a column. A move to the final status asks first when acceptance criteria are unchecked. Cards show type, priority, open questions and an acceptance-criteria progress ring. The page filters the tasks; the board only shows and moves them. The workspace board uses the same columns and cards without moves.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/web/components/Board.tsx](../../../../../../src/web/components/Board.tsx) | [src/web/lib/api.ts](../../../../../../src/web/lib/api.ts) | Moves and reorders tasks | In-process call |
| [src/web/components/TaskCard.tsx](../../../../../../src/web/components/TaskCard.tsx) | [src/web/components/TaskLink.tsx](../../../../../../src/web/components/TaskLink.tsx) | Opens a task | In-process call |
| [src/web/components/TaskCard.tsx](../../../../../../src/web/components/TaskCard.tsx) | [src/web/components/SubtaskTree.tsx](../../../../../../src/web/components/SubtaskTree.tsx) | Nests subtasks | In-process call |
| [src/web/components/TaskCard.tsx](../../../../../../src/web/components/TaskCard.tsx) | [src/web/components/PriorityBars.tsx](../../../../../../src/web/components/PriorityBars.tsx) | Shows task marks | In-process call |
| [src/web/components/Board.tsx](../../../../../../src/web/components/Board.tsx) | [src/core/task-completion.ts](../../../../../../src/core/task-completion.ts) | Checks open criteria | Shared code |
