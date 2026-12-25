---
type: C4 Component
title: Record links
status: stable
groma:
  id: record-links
  parent: backlog-cli
  code:
    - scanner: typescript
      file: src/core/record-links.ts
    - scanner: typescript
      file: src/core/record-backlinks.ts
      symbol: computeRecordBacklinks
    - scanner: typescript
      file: src/utils/record-reference.ts
    - scanner: typescript
      file: src/utils/decision-source-question.ts
description: Finds the links between tasks, documents and decisions
---

Works out which documents and decisions a task names, and which records point back to a document or decision, including records in other workspace projects. An ID in normal text counts as a link; an ID inside code or a Markdown link does not. A link to a record in another project carries that project's key, such as `api::decision-2`. When a target is missing or two records claim it, the result says so instead of guessing.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/core/record-backlinks.ts](../../../../../../src/core/record-backlinks.ts) | [src/file-system/workspace.ts](../../../../../../src/file-system/workspace.ts) | Finds workspace projects | In-process call |
| [src/core/record-links.ts](../../../../../../src/core/record-links.ts) | [src/core/record-lifecycle.ts](../../../../../../src/core/record-lifecycle.ts) | Follows replaced decisions | In-process call |
