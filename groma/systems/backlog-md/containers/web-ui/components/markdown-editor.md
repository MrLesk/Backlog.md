---
type: C4 Component
title: Markdown editor
status: stable
groma:
  id: markdown-editor
  parent: web-ui
  code:
    - scanner: react
      file: src/web/components/MarkdownEditor.tsx
    - scanner: typescript
      file: src/web/components/MarkdownEditor.tsx
    - scanner: typescript
      file: src/web/components/markdown-editor/codemirror-setup.ts
    - scanner: typescript
      file: src/web/components/markdown-editor/commands.ts
    - scanner: react
      file: src/web/components/markdown-editor/EditorToolbar.tsx
    - scanner: typescript
      file: src/web/components/markdown-editor/EditorToolbar.tsx
    - scanner: typescript
      file: src/web/components/markdown-editor/html-to-markdown.ts
    - scanner: typescript
      file: src/web/components/markdown-editor/labels.ts
  technology: CodeMirror
description: Editor for task, document and decision text with a live preview
---

Shows the text in write, split or preview mode and remembers the choice. The toolbar and shortcuts format text and insert tables, callouts and links to records. Pasted rich text becomes Markdown, and pasted or dropped files are uploaded as attachments. IDs of known records are highlighted and show a short card on hover.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/web/components/MarkdownEditor.tsx](../../../../../../src/web/components/MarkdownEditor.tsx) | [src/web/components/DocumentationDetail.tsx](../../../../../../src/web/components/DocumentationDetail.tsx) | Reports edited text | React props |
| [src/web/components/MarkdownEditor.tsx](../../../../../../src/web/components/MarkdownEditor.tsx) | [src/web/components/DecisionEditor.tsx](../../../../../../src/web/components/DecisionEditor.tsx) | Reports edited text | React props |
| [src/web/components/MarkdownEditor.tsx](../../../../../../src/web/components/MarkdownEditor.tsx) | [src/web/components/MermaidMarkdown.tsx](../../../../../../src/web/components/MermaidMarkdown.tsx) | Previews the text | In-process call |
| [src/web/components/MarkdownEditor.tsx](../../../../../../src/web/components/MarkdownEditor.tsx) | [src/web/lib/api.ts](../../../../../../src/web/lib/api.ts) | Uploads attachments | In-process call |

## Derived relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/web/components/MarkdownEditor.tsx](../../../../../../src/web/components/MarkdownEditor.tsx) | [src/web/components/DecisionEditor.tsx](../../../../../../src/web/components/DecisionEditor.tsx) | Invokes supplied callback: onChange | react |
| [src/web/components/MarkdownEditor.tsx](../../../../../../src/web/components/MarkdownEditor.tsx) | [src/web/components/DocumentationDetail.tsx](../../../../../../src/web/components/DocumentationDetail.tsx) | Invokes supplied callback: onChange | react |
