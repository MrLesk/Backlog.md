---
type: C4 Component
title: Project overview
status: stable
groma:
  id: overview
  parent: backlog-cli
  code:
    - scanner: typescript
      file: src/core/overview.ts
description: Works out what waits for a person, what is in progress and what comes next
---

The start pages of the terminal and the browser show the same summary. This part takes a project's tasks, decisions and drafts and picks out the open questions, proposed decisions and drafts that wait for a person, the tasks in progress, the next ready tasks and the recently finished ones. It reads no files, so the browser runs the same code.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/core/overview.ts](../../../../../../src/core/overview.ts) | [src/utils/task-questions.ts](../../../../../../src/utils/task-questions.ts) | Finds open questions | In-process call |
