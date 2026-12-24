---
type: C4 Component
title: Task identity
status: stable
groma:
  id: task-identity
  parent: backlog-cli
  code:
    - scanner: typescript
      file: src/core/task-identity-index.ts
    - scanner: typescript
      file: src/utils/task-id.ts
    - scanner: typescript
      file: src/utils/entity-id.ts
    - scanner: typescript
      file: src/utils/task-path.ts
    - scanner: typescript
      file: src/utils/prefix-config.ts
    - scanner: typescript
      file: src/utils/decision-id.ts
    - scanner: typescript
      file: src/utils/document-id.ts
    - scanner: typescript
      file: src/core/duplicate-task-repair.ts
    - scanner: typescript
      file: src/utils/duplicate-detection.ts
    - scanner: typescript
      file: src/core/record-ids.ts
description: Parses, allocates and resolves IDs, and fails closed on ambiguity
---

Owns ID prefixes and numbering for tasks, subtasks, drafts, docs, decisions and milestones, maps IDs to files, and resolves an ID against the working copy and other branches. Before it gives out a new number it checks the files, every branch and the linked worktrees under a lock, so parallel agents do not get the same ID. When two files claim one identity it refuses to guess and names both files. `backlog doctor` uses the duplicate detection and repair here to preview and fix duplicate task IDs.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/core/record-ids.ts](../../../../../../src/core/record-ids.ts) | [src/git/record-reader.ts](../../../../../../src/git/record-reader.ts) | Finds IDs on branches | In-process call |
| [src/core/record-ids.ts](../../../../../../src/core/record-ids.ts) | [src/file-system/operations.ts](../../../../../../src/file-system/operations.ts) | Finds IDs in files | In-process call |
| [src/core/duplicate-task-repair.ts](../../../../../../src/core/duplicate-task-repair.ts) | [src/core/backlog.ts](../../../../../../src/core/backlog.ts) | Reads tasks to compare | In-process call |
