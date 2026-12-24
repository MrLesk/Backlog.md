---
type: C4 Component
title: Statistics
status: stable
groma:
  id: statistics
  parent: backlog-cli
  code:
    - scanner: typescript
      file: src/core/statistics.ts
    - scanner: typescript
      file: src/commands/statistics.ts
    - scanner: typescript
      file: src/core/statistics-loader.ts
    - scanner: typescript
      file: src/ui/statistics-tui.ts
    - scanner: typescript
      file: src/core/statistics-distributions.ts
    - scanner: typescript
      file: src/core/statistics-model.ts
    - scanner: typescript
      file: src/core/statistics-portfolio.ts
    - scanner: typescript
      file: src/core/statistics-rigor.ts
    - scanner: typescript
      file: src/core/statistics-tasks.ts
    - scanner: typescript
      file: src/core/statistics-time.ts
    - scanner: typescript
      file: src/formatters/statistics-plain-text.ts
    - scanner: typescript
      file: src/ui/statistics-tui-model.ts
description: Project and workspace statistics for the CLI, terminal and web app
---

Loads the tasks of a project or workspace and calculates its numbers for a chosen period: tasks by status, type and priority, finished tasks per week, how long work takes and how long questions wait for an answer, blockers, stale tasks, workload and milestones. It also measures how completely tasks are specified. `backlog statistics`, the Statistics tab in the terminal and the browser use the same calculations.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/core/statistics-loader.ts](../../../../../../src/core/statistics-loader.ts) | [src/core/backlog.ts](../../../../../../src/core/backlog.ts) | Loads tasks | In-process call |
| [src/core/statistics-loader.ts](../../../../../../src/core/statistics-loader.ts) | [src/ui/app-shell.ts](../../../../../../src/ui/app-shell.ts) | Reports loading progress | Callback |
| [src/core/statistics-loader.ts](../../../../../../src/core/statistics-loader.ts) | [src/file-system/workspace.ts](../../../../../../src/file-system/workspace.ts) | Finds workspace projects | In-process call |

## Derived relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/core/statistics-loader.ts](../../../../../../src/core/statistics-loader.ts) | [src/ui/app-shell.ts](../../../../../../src/ui/app-shell.ts) | Invokes supplied callback: progressCallback | typescript |
