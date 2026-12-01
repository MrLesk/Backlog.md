---
id: BACK-859
title: Color diagrams and code blocks from the shared palette
status: To Do
assignee:
  - '@claude'
created_date: '2026-12-01T21:42:38Z'
labels:
  - web
dependencies:
  - BACK-831
references:
  - src/web/utils/mermaid.ts
  - src/web/components/MermaidMarkdown.tsx
  - src/web/lib/code-tokens.ts
  - src/web/styles/source.css
type: enhancement
ordinal: 452000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Mermaid diagrams render with the stock themes of the Mermaid library: lavender boxes in light, gray in dark. Neither belongs to the palette of the product, so a diagram in a document looks pasted in from another tool. Code blocks in rendered Markdown have the same problem in a smaller way: they color keywords and strings with a different set of colors than the file viewer, so the same lines look different in a document and in the viewer.

The stylesheet already defines the palette and the syntax colors of the file viewer as tokens. Diagrams and Markdown code should read those tokens.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Diagrams in tasks, documents and decisions draw their boxes, lines, labels and backgrounds in colors from the shared tokens, in light and in dark
- [ ] #2 Switching the theme recolors the diagrams on the page without a reload
- [ ] #3 Code blocks in rendered Markdown color keywords, strings, numbers and comments with the same syntax tokens the file viewer uses, in light and in dark
- [ ] #4 Text inside diagrams and code blocks keeps a contrast of at least 4.5 to 1 against its background in both themes
- [ ] #5 The colors have one source, the token block of the stylesheet; the diagram code reads them from there and repeats no color value
- [ ] #6 Flowchart and sequence diagrams are checked in both themes, and a diagram kind that keeps colors of its own is named in the task notes
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 bun run check:types passes when TypeScript touched
- [ ] #2 bun run check . passes when formatting/linting touched
- [ ] #3 bun test (or scoped test) passes
<!-- DOD:END -->
