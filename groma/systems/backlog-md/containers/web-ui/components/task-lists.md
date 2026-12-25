---
type: C4 Component
title: Task lists
status: stable
groma:
  id: task-lists
  parent: web-ui
  code:
    - scanner: react
      file: src/web/components/TaskList.tsx
    - scanner: typescript
      file: src/web/components/TaskList.tsx
      symbol: TaskList
    - scanner: react
      file: src/web/components/DraftsList.tsx
    - scanner: typescript
      file: src/web/components/DraftsList.tsx
      symbol: DraftsList
    - scanner: react
      file: src/web/components/TasksPage.tsx
    - scanner: typescript
      file: src/web/components/TasksPage.tsx
      symbol: TasksPage
    - scanner: react
      file: src/web/components/TaskFilterPanel.tsx
    - scanner: typescript
      file: src/web/components/TaskFilterPanel.tsx
    - scanner: react
      file: src/web/components/TaskToolbar.tsx
    - scanner: typescript
      file: src/web/components/TaskToolbar.tsx
    - scanner: typescript
      file: src/web/lib/task-filters.ts
    - scanner: typescript
      file: src/web/lib/task-view.ts
    - scanner: typescript
      file: src/web/lib/use-task-text-search.ts
      symbol: useTaskTextSearch
    - scanner: react
      file: src/web/components/CleanupButton.tsx
    - scanner: typescript
      file: src/web/components/CleanupButton.tsx
      symbol: CleanupButton
    - scanner: react
      file: src/web/components/CleanupModal.tsx
    - scanner: typescript
      file: src/web/components/CleanupModal.tsx
      symbol: CleanupModal
description: The Tasks page with its filters and list, and the Drafts page
---

The Tasks page keeps its layout, search and filters in the address, so a link shows the same tasks. It filters with the shared task search and hands the result to the list here, the Kanban board or the flow view. The list groups tasks by status, and the Completed and Archived tabs show tasks that left the board. The cleanup dialog moves old finished tasks to Completed. The Drafts page lists drafts, which can be edited, promoted to tasks, restored or deleted.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/web/components/CleanupModal.tsx](../../../../../../src/web/components/CleanupModal.tsx) | [src/web/components/ProjectOverview.tsx](../../../../../../src/web/components/ProjectOverview.tsx) | Reports cleanup results | React props |
| [src/web/components/CleanupModal.tsx](../../../../../../src/web/components/CleanupModal.tsx) | [src/web/lib/api.ts](../../../../../../src/web/lib/api.ts) | Moves finished tasks | In-process call |
| [src/web/components/TasksPage.tsx](../../../../../../src/web/components/TasksPage.tsx) | [src/web/lib/api.ts](../../../../../../src/web/lib/api.ts) | Loads tasks off the board | In-process call |
| [src/web/components/TaskList.tsx](../../../../../../src/web/components/TaskList.tsx) | [src/web/components/TaskLink.tsx](../../../../../../src/web/components/TaskLink.tsx) | Opens a task | In-process call |
| [src/web/components/DraftsList.tsx](../../../../../../src/web/components/DraftsList.tsx) | [src/web/lib/api.ts](../../../../../../src/web/lib/api.ts) | Loads and promotes drafts | In-process call |
| [src/web/components/DraftsList.tsx](../../../../../../src/web/components/DraftsList.tsx) | [src/web/components/TaskLink.tsx](../../../../../../src/web/components/TaskLink.tsx) | Opens a draft | In-process call |
| [src/web/components/TasksPage.tsx](../../../../../../src/web/components/TasksPage.tsx) | [src/web/App.tsx](../../../../../../src/web/App.tsx) | Requests a data refresh | React props |
| [src/web/components/TasksPage.tsx](../../../../../../src/web/components/TasksPage.tsx) | [src/web/components/Board.tsx](../../../../../../src/web/components/Board.tsx) | Shows the Board layout | In-process call |
| [src/web/components/TasksPage.tsx](../../../../../../src/web/components/TasksPage.tsx) | [src/web/components/TaskFlowView.tsx](../../../../../../src/web/components/TaskFlowView.tsx) | Shows the Flow layout | In-process call |
| [src/web/components/TaskList.tsx](../../../../../../src/web/components/TaskList.tsx) | [src/web/components/SubtaskControls.tsx](../../../../../../src/web/components/SubtaskControls.tsx) | Nests subtasks | In-process call |
| [src/web/components/TaskList.tsx](../../../../../../src/web/components/TaskList.tsx) | [src/web/components/StatusMark.tsx](../../../../../../src/web/components/StatusMark.tsx) | Shows task marks | In-process call |
| [src/web/components/TaskFilterPanel.tsx](../../../../../../src/web/components/TaskFilterPanel.tsx) | [src/web/components/ui/SelectPopover.tsx](../../../../../../src/web/components/ui/SelectPopover.tsx) | Picks filter values | In-process call |
| [src/web/components/TasksPage.tsx](../../../../../../src/web/components/TasksPage.tsx) | [src/utils/task-search.ts](../../../../../../src/utils/task-search.ts) | Filters tasks | Shared code |

## Derived relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/web/components/CleanupModal.tsx](../../../../../../src/web/components/CleanupModal.tsx) | [src/web/components/ProjectOverview.tsx](../../../../../../src/web/components/ProjectOverview.tsx) | Invokes supplied callbacks: onClose, onSuccess | react |
| [src/web/components/TasksPage.tsx](../../../../../../src/web/components/TasksPage.tsx) | [src/web/App.tsx](../../../../../../src/web/App.tsx) | Invokes supplied callback: onRefreshData | react |
