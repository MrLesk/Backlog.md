---
type: C4 Component
title: Workspace lists
status: stable
groma:
  id: workspace-lists
  parent: backlog-cli
  code:
    - scanner: typescript
      file: src/core/superproject-queries.ts
    - scanner: typescript
      file: src/commands/subproject-read.ts
description: Runs lists and searches over all projects of a workspace
---

At a workspace root, the list, search and view commands for tasks, drafts, documents and decisions read every project. Each project checks the filters itself, and the rows are merged into one list. Every row starts with the name `--project` accepts for its project. An ID without a project is looked up in all of them, and when several have it the command names those projects instead of guessing. The terminal workspace views use the same readers.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/core/superproject-queries.ts](../../../../../../src/core/superproject-queries.ts) | [src/file-system/workspace.ts](../../../../../../src/file-system/workspace.ts) | Finds workspace projects | In-process call |
| [src/core/superproject-queries.ts](../../../../../../src/core/superproject-queries.ts) | [src/core/project-list-queries.ts](../../../../../../src/core/project-list-queries.ts) | Filters each project's records | In-process call |
| [src/commands/subproject-read.ts](../../../../../../src/commands/subproject-read.ts) | [src/formatters/json-output.ts](../../../../../../src/formatters/json-output.ts) | Prints merged lists | In-process call |
| [src/commands/subproject-read.ts](../../../../../../src/commands/subproject-read.ts) | [src/ui/superproject-tui.ts](../../../../../../src/ui/superproject-tui.ts) | Opens workspace lists | In-process call |
