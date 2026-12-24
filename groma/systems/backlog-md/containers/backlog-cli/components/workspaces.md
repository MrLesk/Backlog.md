---
type: C4 Component
title: Workspaces
status: stable
groma:
  id: workspaces
  parent: backlog-cli
  code:
    - scanner: typescript
      file: src/file-system/workspace.ts
    - scanner: typescript
      file: src/core/workspace.ts
    - scanner: typescript
      file: src/utils/subproject-tree.ts
    - scanner: typescript
      file: src/core/workspace-board.ts
    - scanner: typescript
      file: src/commands/workspace.ts
description: Finds the projects of a workspace and their tree
---

A workspace is a folder whose config lists other projects, and a listed project can have projects of its own. This part reads that tree, gives each project a key for `--project`, and reports folders that are missing or form a cycle. `backlog workspace list`, `add` and `remove` manage the list. It also counts each project's open tasks and joins the projects' different statuses into the columns of one shared board.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/file-system/workspace.ts](../../../../../../src/file-system/workspace.ts) | [src/file-system/operations.ts](../../../../../../src/file-system/operations.ts) | Reads project settings | In-process call |
| [src/core/workspace.ts](../../../../../../src/core/workspace.ts) | [src/core/backlog.ts](../../../../../../src/core/backlog.ts) | Loads each project's tasks | In-process call |
