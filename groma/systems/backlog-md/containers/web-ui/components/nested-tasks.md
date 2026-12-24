---
type: C4 Component
title: Nested tasks
status: stable
groma:
  id: nested-tasks
  parent: web-ui
  code:
    - scanner: react
      file: src/web/components/SubtaskControls.tsx
    - scanner: typescript
      file: src/web/components/SubtaskControls.tsx
    - scanner: react
      file: src/web/components/SubtaskTree.tsx
    - scanner: typescript
      file: src/web/components/SubtaskTree.tsx
      symbol: SubtaskTree
    - scanner: typescript
      file: src/web/lib/task-nesting.ts
description: Shows subtasks inside lists, cards and the task page
---

Gives a parent task a marker with the number of its subtasks and how many are done, and opens them in place, level by level. The task list, the board and the task page use the same parts. When filters are set, a level with matching subtasks opens by itself. Which task belongs to which parent comes from the shared subtask rules.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/web/lib/task-nesting.ts](../../../../../../src/web/lib/task-nesting.ts) | [src/utils/task-subtasks.ts](../../../../../../src/utils/task-subtasks.ts) | Groups subtasks | Shared code |
