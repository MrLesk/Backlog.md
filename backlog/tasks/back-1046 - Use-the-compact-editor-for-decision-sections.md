---
id: BACK-1046
title: Use the compact editor for decision sections
status: Done
assignee:
  - '@codex'
created_date: '2026-12-15T22:23:39Z'
updated_date: '2026-12-16T07:31:13Z'
field_updated_at:
  status: '2026-12-16T07:31:13.720Z'
  assignee: '2026-12-16T07:30:28.556Z'
  content: '2026-12-16T07:31:13.720Z'
labels: []
dependencies: []
references:
  - src/web/components/DecisionEditor.tsx
modified_files:
  - src/test/web-markdown-editor-and-panel.test.tsx
  - src/web/components/DecisionEditor.tsx
type: enhancement
ordinal: 625000
workflow_history:
  - at: '2026-12-15T22:23:41Z'
    status: To Do
  - at: '2026-12-16T07:30:28Z'
    from: To Do
    status: In Progress
  - at: '2026-12-16T07:31:13Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3, 4], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Creating or editing a decision shows four full Markdown editors for Context, Decision, Consequences and Alternatives, each with its own attach and cursor-position footer and formatting toolbar, which pushes the form far down the page. The task form met the same pile-up and uses the compact editor. The decision form never got it.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The four decision sections show no attach and cursor-position footer
- [x] #2 Each decision section has the formatting toggle the task sections have
- [x] #3 Attaching files still works in each decision section
- [x] #4 The new and edit decision forms behave the same
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Use the same compact Markdown editor for the four sections in the shared create and edit form. Check formatting and attachments in both modes.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
New and edited decisions now share compact section controls for formatting and attachments. Both new checks failed before the change. All nine editor and panel tests, types and Biome pass.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
New and edited decisions now share compact section controls for formatting and attachments. Both new checks failed before the change. All nine editor and panel tests, types and Biome pass.
<!-- SECTION:FINAL_SUMMARY:END -->
