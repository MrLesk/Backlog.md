---
type: C4 Component
title: Task flow
status: stable
groma:
  id: task-flow
  parent: backlog-cli
  code:
    - scanner: typescript
      file: src/core/task-flow.ts
    - scanner: typescript
      file: src/commands/task-flow.ts
      symbol: runTaskFlow
    - scanner: typescript
      file: src/formatters/task-flow.ts
    - scanner: typescript
      file: src/ui/components/task-flow.ts
      symbol: openTaskFlow
description: Puts open tasks into steps by their dependencies
---

Shows in which order the open tasks of a project can be done. A task gets a step only after all its prerequisites have one, so tasks in a dependency cycle stay without a step. Filters choose the tasks, and their prerequisites are added to keep the order complete. `backlog task flow` prints the steps as text or JSON, the terminal board and task list open them in a popup, and the browser draws them in its Flow layout.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/core/task-flow.ts](../../../../../../src/core/task-flow.ts) | [src/utils/dependency-graph.ts](../../../../../../src/utils/dependency-graph.ts) | Follows prerequisites | In-process call |
| [src/commands/task-flow.ts](../../../../../../src/commands/task-flow.ts) | [src/utils/task-search.ts](../../../../../../src/utils/task-search.ts) | Filters tasks | In-process call |
| [src/commands/task-flow.ts](../../../../../../src/commands/task-flow.ts) | [src/core/workspace.ts](../../../../../../src/core/workspace.ts) | Loads project tasks | In-process call |
