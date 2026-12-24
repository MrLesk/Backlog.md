---
type: C4 Component
title: Terminal overview
status: stable
groma:
  id: terminal-overview
  parent: backlog-cli
  code:
    - scanner: typescript
      file: src/ui/views/overview-view.ts
      symbol: mountOverviewTab
    - scanner: typescript
      file: src/ui/overview-row.ts
    - scanner: typescript
      file: src/ui/superproject-overview-model.ts
  technology: neo-neo-bblessed
description: Overview tab of the terminal app, for a project or a whole workspace
---

For one project it shows what waits for a person, the tasks in progress, up next and recently completed, and can create a task. For a workspace it shows the same waiting list across all projects and the project tree with open task counts, and people can add or remove a project. The workspace view updates while it stays open. In a pipe the workspace summary is printed as text.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/ui/views/overview-view.ts](../../../../../../src/ui/views/overview-view.ts) | [src/core/overview.ts](../../../../../../src/core/overview.ts) | Computes the summary | In-process call |
| [src/ui/views/overview-view.ts](../../../../../../src/ui/views/overview-view.ts) | [src/core/workspace-watch.ts](../../../../../../src/core/workspace-watch.ts) | Watches workspace projects | In-process call |
| [src/ui/views/overview-view.ts](../../../../../../src/ui/views/overview-view.ts) | [src/ui/components/task-composer.ts](../../../../../../src/ui/components/task-composer.ts) | Opens the task form | In-process call |
| [src/ui/superproject-overview-model.ts](../../../../../../src/ui/superproject-overview-model.ts) | [src/core/workspace.ts](../../../../../../src/core/workspace.ts) | Summarizes each project | In-process call |
