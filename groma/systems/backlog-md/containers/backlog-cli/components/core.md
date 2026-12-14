---
type: C4 Component
title: Core
status: stable
groma:
  id: core
  parent: backlog-cli
  code:
    - scanner: typescript
      file: src/core/backlog.ts
    - scanner: typescript
      file: src/index.ts
    - scanner: typescript
      file: src/utils/task-builders.ts
    - scanner: typescript
      file: src/utils/task-edit-builder.ts
      symbol: buildTaskUpdateInput
    - scanner: typescript
      file: src/types/task-edit-args.ts
    - scanner: typescript
      file: src/utils/assignee.ts
      symbol: normalizeAssignee
    - scanner: typescript
      file: src/utils/due-date.ts
      symbol: normalizeDueDate
    - scanner: typescript
      file: src/utils/task-updated-date.ts
      symbol: upsertTaskUpdatedDate
    - scanner: typescript
      file: src/utils/status-callback.ts
    - scanner: typescript
      file: src/utils/editor.ts
    - scanner: typescript
      file: src/core/reorder.ts
    - scanner: typescript
      file: src/utils/task-sorting.ts
    - scanner: typescript
      file: src/types/index.ts
description: Shared domain API every surface uses to read and change Backlog data
---

The CLI, terminal and web server each use a Core for the project. It validates changes to tasks, drafts, docs, decisions and milestones, keeps the content store current and opens the developer's editor for raw edits. It can also commit through Git and run the configured status change callback. The shared domain types live here too.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/core/backlog.ts](../../../../../../src/core/backlog.ts) | [src/file-system/operations.ts](../../../../../../src/file-system/operations.ts) | Saves and loads records | In-process call |
| [src/core/backlog.ts](../../../../../../src/core/backlog.ts) | [src/git/operations.ts](../../../../../../src/git/operations.ts) | Auto-commits changes | In-process call |
| [src/core/backlog.ts](../../../../../../src/core/backlog.ts) | [src/core/content-store.ts](../../../../../../src/core/content-store.ts) | Publishes saved tasks | In-process call |
| [src/core/backlog.ts](../../../../../../src/core/backlog.ts) | [src/core/task-loader.ts](../../../../../../src/core/task-loader.ts) | Loads branch task state | In-process call |
| [src/core/backlog.ts](../../../../../../src/core/backlog.ts) | [src/core/task-identity-index.ts](../../../../../../src/core/task-identity-index.ts) | Resolves task identities | In-process call |
| [src/core/backlog.ts](../../../../../../src/core/backlog.ts) | [src/utils/status.ts](../../../../../../src/utils/status.ts) | Validates statuses | In-process call |
