---
type: C4 Component
title: Workspace record moves
status: stable
groma:
  id: workspace-records
  parent: backlog-cli
  code:
    - scanner: typescript
      file: src/core/workspace-records.ts
    - scanner: typescript
      file: src/core/workspace-links.ts
      symbol: prepareRecordMove
description: Moves documents and decisions between a project and its workspace
---

`backlog doc promote` and `backlog decision promote` move a record from a project up to its workspace, and `demote` moves it back down. The browser offers the same moves. This part locks both projects, gives the record an ID in its new place, moves a document's attachments and updates the links to it in every project. If one of those updates fails, all changed files get their old content back.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/core/workspace-records.ts](../../../../../../src/core/workspace-records.ts) | [src/core/backlog.ts](../../../../../../src/core/backlog.ts) | Saves the moved record | In-process call |
| [src/core/workspace-records.ts](../../../../../../src/core/workspace-records.ts) | [src/core/assets.ts](../../../../../../src/core/assets.ts) | Moves attachments | In-process call |
| [src/core/workspace-records.ts](../../../../../../src/core/workspace-records.ts) | [src/core/workspace.ts](../../../../../../src/core/workspace.ts) | Finds the target project | In-process call |
| [src/core/workspace-links.ts](../../../../../../src/core/workspace-links.ts) | [src/core/record-links.ts](../../../../../../src/core/record-links.ts) | Finds links to rewrite | In-process call |
| [src/core/workspace-links.ts](../../../../../../src/core/workspace-links.ts) | [src/file-system/operations.ts](../../../../../../src/file-system/operations.ts) | Rewrites linked records | In-process call |
