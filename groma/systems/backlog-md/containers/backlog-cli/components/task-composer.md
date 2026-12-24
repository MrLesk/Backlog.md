---
type: C4 Component
title: Task composer
status: stable
groma:
  id: task-composer
  parent: backlog-cli
  code:
    - scanner: typescript
      file: src/ui/components/task-composer.ts
    - scanner: typescript
      file: src/ui/components/composer-input.ts
  technology: neo-neo-bblessed
description: Form for a new task or draft in the terminal app
---

A keyboard-driven form for a new task or draft: title, description, due date, status, type and priority. The board, the task list, the Overview and the Drafts tab open it without leaving the screen. Choices come from the project config, and the input is checked before the core writes anything.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/ui/components/task-composer.ts](../../../../../../src/ui/components/task-composer.ts) | [src/utils/task-type-config.ts](../../../../../../src/utils/task-type-config.ts) | Reads field choices | In-process call |
| [src/ui/components/task-composer.ts](../../../../../../src/ui/components/task-composer.ts) | [src/ui/components/filter-popup.ts](../../../../../../src/ui/components/filter-popup.ts) | Uses shared popups | In-process call |
