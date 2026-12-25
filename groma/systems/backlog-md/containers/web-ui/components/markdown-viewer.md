---
type: C4 Component
title: Markdown viewer
status: stable
groma:
  id: markdown-viewer
  parent: web-ui
  code:
    - scanner: react
      file: src/web/components/MermaidMarkdown.tsx
    - scanner: typescript
      file: src/web/components/MermaidMarkdown.tsx
      symbol: MermaidMarkdown
    - scanner: typescript
      file: src/web/utils/mermaid.ts
      symbol: renderMermaidIn
    - scanner: typescript
      file: src/web/utils/task-id-links.ts
    - scanner: react
      file: src/web/contexts/TaskIdIndexContext.tsx
    - scanner: typescript
      file: src/web/contexts/TaskIdIndexContext.tsx
    - scanner: typescript
      file: src/web/utils/reading-markdown.ts
  technology: '@uiw/react-markdown-preview, Mermaid'
description: Renders Markdown with Mermaid diagrams and links to records
---

Renders task, document and decision Markdown in the browser and draws Mermaid diagrams. IDs of known tasks, documents and decisions become links that open the record in place. HTML in the text is shown as plain text and never runs.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/web/components/MermaidMarkdown.tsx](../../../../../../src/web/components/MermaidMarkdown.tsx) | [src/web/components/TaskLink.tsx](../../../../../../src/web/components/TaskLink.tsx) | Links to records | In-process call |
