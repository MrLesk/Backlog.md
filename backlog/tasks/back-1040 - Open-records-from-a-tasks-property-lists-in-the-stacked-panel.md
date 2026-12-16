---
id: BACK-1040
title: Open records from a task's property lists in the stacked panel
status: Done
assignee:
  - '@codex'
created_date: '2026-12-15T22:23:29Z'
updated_date: '2026-12-16T07:29:37Z'
field_updated_at:
  status: '2026-12-16T07:29:37.486Z'
  assignee: '2026-12-16T07:28:37.067Z'
  content: '2026-12-16T07:29:37.486Z'
labels: []
dependencies: []
references:
  - src/web/components/RecordProjects.tsx
  - src/web/components/MermaidMarkdown.tsx
modified_files:
  - src/test/web-markdown-editor-and-panel.test.tsx
  - src/web/components/MermaidMarkdown.tsx
  - src/web/components/RecordProjects.tsx
type: bug
ordinal: 619000
workflow_history:
  - at: '2026-12-15T22:23:31Z'
    status: To Do
  - at: '2026-12-16T07:28:37Z'
    from: To Do
    status: In Progress
  - at: '2026-12-16T07:29:37Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3, 4, 5], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
In a task panel, a document or decision ID in the task's text opens in a stacked side panel with a Back button, but the same record in the Decisions, Documentation or References list, or the link to a promoted decision, leaves the task for the record's full page. Two links to the same record in one panel behave differently and nothing says which is which. Records of another project keep leaving the page, because a local panel could show a different record with the same ID.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 A plain click on a document or decision in a task's Decisions, Documentation or References list opens it in the stacked panel with Back to the task
- [x] #2 A plain click on a promoted decision link opens that decision in the stacked panel
- [x] #3 Ctrl or Cmd click on these links still opens the record's full page, and the promoted-decision address keeps its source-question check there
- [x] #4 Records owned by another project still open their own project's page
- [x] #5 Backlinks on a document or decision full page keep opening the record's page
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Handle local task property links through the same panel navigation as Markdown. Preserve the full link for other projects, full-page backlinks and modified clicks.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Property links and promoted decisions use the Markdown panel stack for local clicks. Full URLs keep source checks, modified clicks and cross-project navigation. The failing property-link regression now passes alongside existing record, scroll, Back and deep-link tests. Types and Biome pass.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Property links and promoted decisions use the Markdown panel stack for local clicks. Full URLs keep source checks, modified clicks and cross-project navigation. The failing property-link regression now passes alongside existing record, scroll, Back and deep-link tests. Types and Biome pass.
<!-- SECTION:FINAL_SUMMARY:END -->
