---
type: C4 Component
title: Task browser
status: stable
groma:
  id: task-browser
  parent: backlog-cli
  code:
    - scanner: typescript
      file: src/ui/task-viewer-with-search.ts
    - scanner: typescript
      file: src/ui/components/task-comment.ts
      symbol: addTaskComment
    - scanner: typescript
      file: src/ui/components/task-questions.ts
      symbol: editTaskQuestions
    - scanner: typescript
      file: src/ui/components/question-decision.ts
      symbol: openQuestionDecision
    - scanner: typescript
      file: src/ui/components/task-outline.ts
  technology: neo-neo-bblessed
description: Searchable task list and detail pane in the terminal
---

The Tasks tab, which `backlog task list` and `backlog task view` open directly: a filterable, searchable list beside a detail pane that shows acceptance criteria, dependencies, readiness and questions. Pressing edit opens the task file in the developer's editor through the core. From here people can also add a comment, answer a question, turn an answer into a decision and walk through parent tasks and subtasks.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/ui/task-viewer-with-search.ts](../../../../../../src/ui/task-viewer-with-search.ts) | [src/core/backlog.ts](../../../../../../src/core/backlog.ts) | Loads and edits tasks | In-process call |
| [src/ui/task-viewer-with-search.ts](../../../../../../src/ui/task-viewer-with-search.ts) | [src/ui/components/generic-list.ts](../../../../../../src/ui/components/generic-list.ts) | Renders task lists | In-process call |
| [src/ui/task-viewer-with-search.ts](../../../../../../src/ui/task-viewer-with-search.ts) | [src/utils/task-search.ts](../../../../../../src/utils/task-search.ts) | Searches and filters tasks | In-process call |
| [src/ui/task-viewer-with-search.ts](../../../../../../src/ui/task-viewer-with-search.ts) | [src/ui/app-shell.ts](../../../../../../src/ui/app-shell.ts) | Reports selection and filters | Callback |
| [src/ui/task-viewer-with-search.ts](../../../../../../src/ui/task-viewer-with-search.ts) | [src/core/task-detail.ts](../../../../../../src/core/task-detail.ts) | Loads task details | In-process call |
| [src/ui/task-viewer-with-search.ts](../../../../../../src/ui/task-viewer-with-search.ts) | [src/ui/components/task-composer.ts](../../../../../../src/ui/components/task-composer.ts) | Opens the task form | In-process call |
| [src/ui/task-viewer-with-search.ts](../../../../../../src/ui/task-viewer-with-search.ts) | [src/ui/components/task-flow.ts](../../../../../../src/ui/components/task-flow.ts) | Opens dependency steps | In-process call |
| [src/ui/task-viewer-with-search.ts](../../../../../../src/ui/task-viewer-with-search.ts) | [src/ui/components/task-architecture.ts](../../../../../../src/ui/components/task-architecture.ts) | Opens touched map parts | In-process call |

## Derived relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/ui/task-viewer-with-search.ts](../../../../../../src/ui/task-viewer-with-search.ts) | [src/ui/app-shell.ts](../../../../../../src/ui/app-shell.ts) | Invokes supplied callbacks: onFilterChange, onQuit, onTaskChange, subscribeUpdates | typescript |
| [src/ui/task-viewer-with-search.ts](../../../../../../src/ui/task-viewer-with-search.ts) | [src/ui/board.ts](../../../../../../src/ui/board.ts) | Invokes supplied callback: onDismiss | typescript |
