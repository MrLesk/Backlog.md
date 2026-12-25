---
type: C4 Component
title: Task lifecycle
status: stable
groma:
  id: task-lifecycle
  parent: backlog-cli
  code:
    - scanner: typescript
      file: src/core/task-lifecycle.ts
    - scanner: typescript
      file: src/core/task-completion.ts
    - scanner: typescript
      file: src/core/workflow-history.ts
    - scanner: typescript
      file: src/utils/task-questions.ts
description: Decides what a task allows and records its workflow history
---

Every interface asks this part which actions a task allows: archived tasks, copies on another branch and tasks on an exported site are read-only. It checks the fields the browser sends for new and changed tasks, and stops a move to the final status while acceptance criteria are unchecked, unless the person confirms it. It also works out whether a task's questions are open, answered or already turned into a decision. Core uses it to write one history entry for each command that changes the status or the checkboxes.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/core/task-completion.ts](../../../../../../src/core/task-completion.ts) | [src/core/task-detail.ts](../../../../../../src/core/task-detail.ts) | Counts checked criteria | In-process call |
| [src/core/task-lifecycle.ts](../../../../../../src/core/task-lifecycle.ts) | [src/utils/decision-source-question.ts](../../../../../../src/utils/decision-source-question.ts) | Matches answers to decisions | In-process call |
