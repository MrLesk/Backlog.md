---
id: BACK-1153
title: Hide HTML comments in rendered Markdown
status: Done
assignee:
  - '@codex'
created_date: '2026-12-26T18:16:58Z'
updated_date: '2026-12-26T18:23:46Z'
field_updated_at:
  status: '2026-12-26T18:23:46.657Z'
  content: '2026-12-26T18:23:46.657Z'
labels: []
dependencies: []
references:
  - https://github.com/MrLesk/Backlog.md/issues/1427
  - markdown-viewer
modified_files:
  - src/web/utils/reading-markdown.ts
  - src/web/components/MermaidMarkdown.tsx
  - src/test/mermaid-markdown.test.tsx
type: bug
ordinal: 699000
workflow_history:
  - at: '2026-12-26T18:17:01Z'
    status: In Progress
  - at: '2026-12-26T18:23:46Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Authors use HTML comments for notes to the next editor. The browser has displayed those notes to readers since BACK-724 made HTML literal in Markdown previews.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Complete HTML comments in prose disappear in the web reader, editor preview and static browser export. Their contents produce no links or empty paragraphs.
- [x] #2 Inline and block code keep comment examples visible. Ordinary HTML remains literal text and Markdown links still work.
- [x] #3 Editing or reopening a record preserves the original comments in its Markdown.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Reproduce the reader issue in the existing Markdown rendering tests. Include a task mention, formatting, multi-line comments and code examples.
2. Handle comments in the shared Markdown preview before headings and task links, keeping HTML parsing disabled and the source unchanged.
3. Check live and exported pages, including the editor source. Run the focused tests, types and lint checks.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
The new preview test showed both comment text and links before the fix. Reading both delimiters from prose keeps a closing marker in a code example from swallowing text after an unfinished comment. Decision sections are filtered before measuring heading positions.

All 68 tests passed in mermaid-markdown, web-records-2-0 and web-markdown-editor-and-panel. Type checks, lint, formatting and the CLI build passed. Chromium showed the expected text in live and exported documents, decisions and tasks, including task comments. All four decision headings were present. In split mode the source kept the comments and the preview hid them. Editing, saving and reopening the document preserved the comments.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
The browser hides complete HTML comments in prose while keeping examples in code and unfinished comments visible. The Markdown stays intact in the editor, on disk and in static export data. Anyone with the export can still read the source.
<!-- SECTION:FINAL_SUMMARY:END -->
