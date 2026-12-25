---
id: BACK-987
title: Focus new record titles and expose one Markdown input per field
status: Done
assignee:
  - '@codex'
created_date: '2026-12-14T01:23:24Z'
updated_date: '2026-12-14T01:28:48Z'
field_updated_at:
  status: '2026-12-14T01:28:30.687Z'
  content: '2026-12-14T01:28:48.146Z'
labels: []
dependencies: []
references:
  - docs-and-decisions
  - src/web/components/MarkdownEditor.tsx
  - src/web/components/RecordPage.tsx
modified_files:
  - src/test/web-records-2-0.test.tsx
  - src/web/components/RecordPage.tsx
  - src/web/components/DocumentationDetail.tsx
  - src/web/components/DecisionEditor.tsx
  - src/web/components/MarkdownEditor.tsx
  - src/test/web-markdown-editor-and-panel.test.tsx
type: bug
ordinal: 566000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Chrome shows both a Markdown editor and a second one-pixel textbox named Document text, with the same problem in every decision section. New docs and decisions open with focus on the page. A blank document also offers Create even though saving it is refused.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 On a new doc or decision, focus the title so typing can start immediately. Keep document Create and Save disabled when the title has only whitespace, as on decisions.
- [x] #2 Expose a single named Markdown textbox in Write or Split, using the visible editor for text entry. Keep Preview, pasted files, draft protection and navigation working.
- [x] #3 Check creation, editing and navigation in the browser tests and Chrome, then run types, style and build checks.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Reproduce the blank Create button, missing focus and duplicate input in the record flows. Check how the existing Markdown tests enter and read text.
2. Let the title take initial focus during creation, guard document saves and remove the extra textarea. Keep saved view preferences intact.
3. Exercise the visible editor for paste, unsaved navigation and linked panels. Check Chrome, the focused web tests, types, Biome, code hygiene and the compiled browser.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Chrome showed two Document text controls, duplicate decision inputs and an empty Create button that accepted clicks. Before the fix, three DOM checks failed for the missing focus, title gate and duplicate textbox. With the fix, all 234 web tests passed using the visible editor for text, file paste and draft navigation. A separate edit run verified whitespace, corrected titles, Split, Preview, Write and Cancel. Bun type checking, TypeScript, Biome, codehygiene and the production build passed. Confirmed the compiled server sends the new editor. Chrome verified the original defect. The post-fix checks used the DOM suite and the compiled bundle.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
New docs and decisions focus the title. Document Create and Save require nonblank text. The visible Markdown editor is the only textbox for each section, and the saved view preference is unchanged.
<!-- SECTION:FINAL_SUMMARY:END -->
