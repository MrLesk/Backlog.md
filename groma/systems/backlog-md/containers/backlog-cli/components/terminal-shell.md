---
type: C4 Component
title: Terminal app
status: stable
groma:
  id: terminal-shell
  parent: backlog-cli
  code:
    - scanner: typescript
      file: src/ui/app-shell.ts
    - scanner: typescript
      file: src/ui/components/top-nav.ts
    - scanner: typescript
      file: src/ui/views/view-types.ts
    - scanner: typescript
      file: src/ui/components/splash-popup.ts
    - scanner: typescript
      file: src/ui/unified-view.ts
    - scanner: typescript
      file: src/ui/superproject-session.ts
    - scanner: typescript
      file: src/ui/superproject-overview-tui.ts
      symbol: runSuperprojectOverviewTui
  technology: neo-neo-bblessed
description: Full-screen terminal app with nine tabs and a project switcher
---

`backlog`, `backlog board`, `backlog task list`, `backlog draft list` and `backlog statistics` open the same screen on their own tab: Overview, Kanban, Tasks, Milestones, Drafts, Docs, Decisions, Statistics or Settings. It draws the tab bar with counts, switches tabs with Tab and the number keys, and offers a command palette, a help popup and a quick start guide. It loads the tasks through Core, keeps them fresh with the watchers and shares the filters between the board and the task list. In a workspace it switches between projects, and asks for one when a tab can only show a single project.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/ui/app-shell.ts](../../../../../../src/ui/app-shell.ts) | [src/utils/task-watcher.ts](../../../../../../src/utils/task-watcher.ts) | Watches for task changes | In-process call |
| [src/ui/app-shell.ts](../../../../../../src/ui/app-shell.ts) | [src/core/backlog.ts](../../../../../../src/core/backlog.ts) | Loads project data | In-process call |
| [src/ui/app-shell.ts](../../../../../../src/ui/app-shell.ts) | [src/ui/tui.ts](../../../../../../src/ui/tui.ts) | Creates the screen | In-process call |
| [src/ui/app-shell.ts](../../../../../../src/ui/app-shell.ts) | [src/file-system/workspace.ts](../../../../../../src/file-system/workspace.ts) | Finds workspace projects | In-process call |
| [src/ui/app-shell.ts](../../../../../../src/ui/app-shell.ts) | [src/ui/views/overview-view.ts](../../../../../../src/ui/views/overview-view.ts) | Shows the Overview tab | In-process call |
| [src/ui/app-shell.ts](../../../../../../src/ui/app-shell.ts) | [src/ui/board.ts](../../../../../../src/ui/board.ts) | Shows the Kanban tab | In-process call |
| [src/ui/app-shell.ts](../../../../../../src/ui/app-shell.ts) | [src/ui/task-viewer-with-search.ts](../../../../../../src/ui/task-viewer-with-search.ts) | Shows the Tasks tab | In-process call |
| [src/ui/app-shell.ts](../../../../../../src/ui/app-shell.ts) | [src/ui/views/milestones-view.ts](../../../../../../src/ui/views/milestones-view.ts) | Shows the Milestones tab | In-process call |
| [src/ui/app-shell.ts](../../../../../../src/ui/app-shell.ts) | [src/ui/views/drafts-view.ts](../../../../../../src/ui/views/drafts-view.ts) | Shows the Drafts tab | In-process call |
| [src/ui/app-shell.ts](../../../../../../src/ui/app-shell.ts) | [src/ui/views/docs-view.ts](../../../../../../src/ui/views/docs-view.ts) | Shows the Docs tab | In-process call |
| [src/ui/app-shell.ts](../../../../../../src/ui/app-shell.ts) | [src/ui/views/decisions-view.ts](../../../../../../src/ui/views/decisions-view.ts) | Shows the Decisions tab | In-process call |
| [src/ui/app-shell.ts](../../../../../../src/ui/app-shell.ts) | [src/ui/statistics-tui.ts](../../../../../../src/ui/statistics-tui.ts) | Shows the Statistics tab | In-process call |
| [src/ui/app-shell.ts](../../../../../../src/ui/app-shell.ts) | [src/ui/views/settings-view.ts](../../../../../../src/ui/views/settings-view.ts) | Shows the Settings tab | In-process call |
| [src/ui/app-shell.ts](../../../../../../src/ui/app-shell.ts) | [src/ui/views/workspace-board-view.ts](../../../../../../src/ui/views/workspace-board-view.ts) | Shows the workspace board | In-process call |
| [src/ui/components/splash-popup.ts](../../../../../../src/ui/components/splash-popup.ts) | [src/commands/instructions.ts](../../../../../../src/commands/instructions.ts) | Shows the start guide | In-process call |
