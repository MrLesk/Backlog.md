---
id: BACK-905
title: >-
  Replace Web UI Markdown editor with CodeMirror 6 toolbar, smart paste, and
  right-panel record stack
status: Done
assignee:
  - '@antigravity'
created_date: '2026-12-09T07:32:36Z'
updated_date: '2026-12-09T08:03:55Z'
labels: []
dependencies: []
references:
  - src/web/components/MarkdownEditor.tsx
  - src/web/components/MermaidMarkdown.tsx
  - src/web/components/Layout.tsx
  - src/web/components/TaskPageLayout.tsx
  - src/web/lib/task-links.ts
  - src/web/styles/source.css
modified_files:
  - package.json
  - bun.lock
  - src/web/components/markdown-editor/html-to-markdown.ts
  - src/web/components/markdown-editor/commands.ts
  - src/web/components/markdown-editor/labels.ts
  - src/web/lib/record-panel.ts
  - src/web/components/markdown-editor/codemirror-setup.ts
  - src/web/components/markdown-editor/EditorToolbar.tsx
  - src/web/styles/source.css
  - src/web/components/MarkdownEditor.tsx
  - src/web/utils/task-id-links.ts
  - src/web/components/MermaidMarkdown.tsx
  - src/web/components/TaskPageLayout.tsx
  - src/web/components/RecordInspectPanel.tsx
  - src/web/components/Layout.tsx
  - src/web/components/WorkspacePage.tsx
  - src/test/web-markdown-editor-and-panel.test.tsx
  - tsconfig.json
ordinal: 485000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The current @uiw/react-md-editor wrapper stacks two toolbars over a raw textarea overlay that forces disabled font ligatures, lacks heading size controls and rich formatting tools, cannot convert rich HTML paste to Markdown, and navigates away or replaces panel state without a Back stack when clicking doc, decision, or chained task references.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 MarkdownEditor replaces @uiw/react-md-editor with a zero-shift CodeMirror 6 Write surface, Write/Split/Preview tabs persisted in localStorage (defaulting to Write), and a Jira/GitHub formatting toolbar with a fixed-width 140px text-style dropdown, inline/list/quote/indent tools, link dialog, @ID record picker, 5x5 table grid, GitHub alerts, code/Mermaid picker, and divider
- [x] #2 Editor preserves drag-and-drop, clipboard image/PDF upload to backlog/assets/, and unsaved-changes protection while converting pasted rich HTML into GFM Markdown only at the pasted selection without rewriting untouched Markdown
- [x] #3 Auto-linked task, document, and decision IDs open in the right slide-over panel over the current page (preserving active editors underneath) with a Back navigation stack and scroll restoration, while keeping real hrefs for new-tab Cmd/Ctrl+Click and Write-mode hover cards
- [x] #4 Typecheck, Biome check, focused Web DOM tests, codehygiene, and compiled CLI build pass
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Add CodeMirror 6 packages (@codemirror/state, @codemirror/view, @codemirror/commands, @codemirror/language, @codemirror/lang-markdown, @lezer/highlight, @lezer/markdown), remove @uiw/react-md-editor, switch MermaidMarkdown.tsx to @uiw/react-markdown-preview, and replace .w-md-editor CSS hacks in src/web/styles/source.css.
2. Build src/web/components/markdown-editor/ modules (CodeMirror 6 zero-shift Write view, HTML-to-GFM paste converter, toolbar actions, Jira/GitHub toolbar with fixed 140px text-style dropdown, 5x5 table grid, callouts, code blocks, link dialog, @ID picker, Write-mode ID hover card, and localStorage mode persistence) and wire src/web/components/MarkdownEditor.tsx.
3. Extend Backlog right slide-over panel routing and UI (task-links.ts, TaskLink.tsx, MermaidMarkdown.tsx, RecordPanelOverlay, Layout.tsx, WorkspacePage.tsx, TaskPageLayout.tsx) so clicking auto-linked BACK-*, doc-*, and decision-* IDs opens in the right panel over the current page with a Back navigation stack and scroll restoration while keeping real hrefs for new-tab Cmd/Ctrl+Click.
4. Add/extend Web DOM and unit tests for MarkdownEditor (toolbar, mode persistence, asset upload, HTML paste-as-Markdown) and right-panel record Back stack, then run check:types, Biome check, tests, codehygiene, and build.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Replaced @uiw/react-md-editor with a zero-shift CodeMirror 6 MarkdownEditor featuring GitHub-style Write/Split/Preview tabs (persisted in localStorage), a Jira/GitHub rich formatting toolbar with a fixed-width 140px text-style dropdown, 5x5 table grid, callouts, code/Mermaid block templates, @ID record picker, and HTML paste-as-Markdown, plus right-panel record inspection with a Back stack and scroll restoration across tasks, docs, and decisions.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Delivered CodeMirror 6 MarkdownEditor (replacing @uiw/react-md-editor), Jira/GitHub rich formatting toolbar with fixed 140px text-style dropdown, localStorage mode persistence, rich HTML paste-as-Markdown preserving untouched lines byte-for-byte, Write-mode record hover cards, and right slide-over panel inspection with a Back navigation stack and scroll restoration across tasks, documents, and decisions. Verified with check:types (0 errors across 654 files), Biome check (499 files), codehygiene (0 findings), compiled CLI build, and 112 passing Web DOM and routing tests.
<!-- SECTION:FINAL_SUMMARY:END -->
