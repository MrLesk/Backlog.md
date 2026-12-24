---
type: C4 Component
title: Task references
status: stable
groma:
  id: task-references
  parent: backlog-cli
  code:
    - scanner: typescript
      file: src/core/task-references.ts
    - scanner: typescript
      file: src/core/groma-references.ts
    - scanner: typescript
      file: src/ui/components/task-architecture.ts
description: Recognizes what a task's references name, including Groma parts and flows
---

A reference in a task can be a file, a web address, a document, a decision, or a part or flow of the project's Groma map. This part decides which one it is, so the browser can open each in the right place. It reads the project's `groma/` folder when there is one. In the terminal it opens a popup with the parts of the map the task touches, found through its references and modified files.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/core/groma-references.ts](../../../../../../src/core/groma-references.ts) | [src/git/operations.ts](../../../../../../src/git/operations.ts) | Finds the repository root | In-process call |
| [src/core/groma-references.ts](../../../../../../src/core/groma-references.ts) | [src/markdown/frontmatter.ts](../../../../../../src/markdown/frontmatter.ts) | Reads Groma map files | In-process call |
| [src/core/task-references.ts](../../../../../../src/core/task-references.ts) | [src/utils/record-reference.ts](../../../../../../src/utils/record-reference.ts) | Recognizes record IDs | In-process call |
