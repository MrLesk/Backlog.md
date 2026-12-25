---
type: C4 Component
title: Dependencies and readiness
status: stable
groma:
  id: dependencies
  parent: backlog-cli
  code:
    - scanner: typescript
      file: src/core/task-detail.ts
    - scanner: typescript
      file: src/utils/dependency-graph.ts
    - scanner: typescript
      file: src/utils/readiness.ts
    - scanner: typescript
      file: src/utils/task-subtasks.ts
    - scanner: typescript
      file: src/utils/task-record-index.ts
    - scanner: typescript
      file: src/utils/task-links.ts
description: Dependency graphs, readiness and subtask summaries for task details
---

Builds the task details used by the CLI, terminal and web server. It resolves prerequisites, dependents and subtasks, reports whether a task is ready or blocked and detects dependency cycles. It also decides which links change when a record is deleted or gets a new ID: a deletion drops them, and a move points them at the new ID.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/core/task-detail.ts](../../../../../../src/core/task-detail.ts) | [src/core/backlog.ts](../../../../../../src/core/backlog.ts) | Queries the task corpus | In-process call |
| [src/core/task-detail.ts](../../../../../../src/core/task-detail.ts) | [src/core/record-links.ts](../../../../../../src/core/record-links.ts) | Resolves linked records | In-process call |
