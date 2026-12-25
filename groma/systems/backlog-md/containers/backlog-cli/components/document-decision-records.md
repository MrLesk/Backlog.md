---
type: C4 Component
title: Document and decision records
status: stable
groma:
  id: document-decision-records
  parent: backlog-cli
  code:
    - scanner: typescript
      file: src/core/content-reader.ts
    - scanner: typescript
      file: src/core/record-lifecycle.ts
    - scanner: typescript
      file: src/core/document-adoption.ts
description: Reads documents and decisions and decides what each one allows
---

Core reads documents and decisions through this part. It joins the files in the working copy with the copies on recent branches and in linked worktrees, and keeps two records that claim one ID apart. It also holds the rules for both kinds: when a record can be edited, accepted, archived or restored, which decision replaced which, and which labels and folders are valid. `backlog doc adopt` uses it to turn an existing Markdown file into a document by adding an ID to its header.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/core/content-reader.ts](../../../../../../src/core/content-reader.ts) | [src/git/record-reader.ts](../../../../../../src/git/record-reader.ts) | Reads copies on branches | In-process call |
| [src/core/content-reader.ts](../../../../../../src/core/content-reader.ts) | [src/file-system/operations.ts](../../../../../../src/file-system/operations.ts) | Lists local records | In-process call |
| [src/core/content-reader.ts](../../../../../../src/core/content-reader.ts) | [src/markdown/parser.ts](../../../../../../src/markdown/parser.ts) | Parses records | In-process call |
