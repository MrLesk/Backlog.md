---
type: C4 Component
title: Terminal docs and decisions
status: stable
groma:
  id: terminal-docs-and-decisions
  parent: backlog-cli
  code:
    - scanner: typescript
      file: src/ui/views/docs-view.ts
      symbol: mountDocsTab
    - scanner: typescript
      file: src/ui/views/decisions-view.ts
      symbol: mountDecisionsTab
    - scanner: typescript
      file: src/ui/markdown-document.ts
      symbol: viewMarkdownDocument
  technology: neo-neo-bblessed, @clack/prompts
description: Docs and Decisions tabs of the terminal app
---

Each tab lists its records beside a reader and follows changes in the content store. People can search, filter documents by label and decisions by status, and create, edit, archive, restore or delete a record. They can also accept or reject a decision and adopt a plain Markdown file as a document. Editing opens the developer's editor. `backlog doc view` on a plain Markdown file opens a reader with its own short edit form.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/ui/views/docs-view.ts](../../../../../../src/ui/views/docs-view.ts) | [src/core/backlog.ts](../../../../../../src/core/backlog.ts) | Changes documents | In-process call |
| [src/ui/views/decisions-view.ts](../../../../../../src/ui/views/decisions-view.ts) | [src/core/backlog.ts](../../../../../../src/core/backlog.ts) | Changes decisions | In-process call |
| [src/ui/views/docs-view.ts](../../../../../../src/ui/views/docs-view.ts) | [src/core/record-lifecycle.ts](../../../../../../src/core/record-lifecycle.ts) | Checks allowed actions | In-process call |
