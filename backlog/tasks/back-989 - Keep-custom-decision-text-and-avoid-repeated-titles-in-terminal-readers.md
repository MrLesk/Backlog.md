---
id: BACK-989
title: Keep custom decision text and avoid repeated titles in terminal readers
status: Done
assignee:
  - '@codex'
created_date: '2026-12-14T01:38:48Z'
updated_date: '2026-12-14T01:42:54Z'
field_updated_at:
  status: '2026-12-14T01:42:54.874Z'
  content: '2026-12-14T01:42:54.874Z'
labels: []
dependencies: []
references:
  - markdown
  - markdown-viewer
  - src/ui/views/docs-view.ts
  - src/ui/views/decisions-view.ts
modified_files:
  - src/test/tui-app-shell.test.ts
  - src/markdown/document-title.ts
  - src/web/components/MermaidMarkdown.tsx
  - src/ui/views/docs-view.ts
  - src/ui/superproject-tui.ts
  - src/ui/markdown-document.ts
  - src/ui/views/decisions-view.ts
type: bug
ordinal: 568000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
After editing a decision to include Evidence and a second Context section, the CLI shows both but the Decisions tab silently leaves both out. In Docs, a guide whose body starts with its own heading shows that title twice. The same title is added by other terminal document previews.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 In the Decisions tab, keep free text, custom sections and repeated sections alongside the managed fields. Never expose the structural markers. Keep metadata, lineage and the empty state.
- [x] #2 When the document title is already displayed, omit just the matching leading H1 in terminal readers. Preserve other headings and the original source for editing, storage and plain output.
- [x] #3 Verify the public reader flows with an edited decision and matching and different headings. Run the relevant terminal, Markdown and browser tests and the normal checks.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Compare saved Markdown and CLI output with both terminal readers and the document preview. Identify the existing title and decision rules.
2. Keep the four managed decision fields and add back the other Markdown. Share the browser's exact leading heading check with the terminal without modifying stored text.
3. Exercise an edited decision, a repeated title and an unrelated heading in the terminal. Check the original files, web reader, browser bundles, types, style and interactive tests.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Reproduced both problems in the terminal and saw two failures in the shell suite before the changes. An edited decision now retains its Evidence section and second Context, and the Docs tab shows a single reader heading in the project editor guide. Verified stored files by checksum and compared plain CLI output byte for byte. Checked 11 heading examples, including indented code, CRLF, a different H1 and reference links. Only the opening block normally needs parsing. The 119 focused tests, 42 browser tests, 11 compiled interactive tests, Bun type check, TypeScript, Biome, codehygiene and build passed.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Terminal decision readers now include Markdown outside the four standard fields. The terminal and browser share the rule for identifying a repeated document title. Editing and plain output keep the source.
<!-- SECTION:FINAL_SUMMARY:END -->
