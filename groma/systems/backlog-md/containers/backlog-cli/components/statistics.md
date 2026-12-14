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
description: Project and workspace statistics for the CLI, terminal and web app
---

Loads task data for a project or workspace, counts tasks by status and priority, and reports completion, recent activity, stale tasks and blockers. `backlog statistics` and the browser use the same calculations.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/core/statistics-loader.ts](../../../../../../src/core/statistics-loader.ts) | [src/core/backlog.ts](../../../../../../src/core/backlog.ts) | Loads tasks | In-process call |

## Derived relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/core/statistics-loader.ts](../../../../../../src/core/statistics-loader.ts) | [src/ui/app-shell.ts](../../../../../../src/ui/app-shell.ts) | Invokes supplied callback: progressCallback | typescript |
