---
id: BACK-1038
title: Open a record's full page from the side panel Expand button
status: Done
assignee:
  - '@codex'
created_date: '2026-12-15T22:23:25Z'
updated_date: '2026-12-16T07:25:26Z'
field_updated_at:
  status: '2026-12-16T07:25:26.803Z'
  assignee: '2026-12-16T07:22:21.006Z'
  content: '2026-12-16T07:25:26.803Z'
labels: []
dependencies: []
references:
  - src/web/components/RecordInspectPanel.tsx
modified_files:
  - src/test/web-markdown-editor-and-panel.test.tsx
  - src/web/components/RecordInspectPanel.tsx
type: bug
ordinal: 617000
workflow_history:
  - at: '2026-12-15T22:23:27Z'
    status: To Do
  - at: '2026-12-16T07:22:21Z'
    from: To Do
    status: In Progress
  - at: '2026-12-16T07:25:26Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3, 4], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
In any workspace project, and on the workspace's own document and decision pages, Expand in the record side panel opens an address with the project path twice and shows a blank page that a reload does not fix. The panel is how people read linked documents and decisions, and Expand is its only way to the full page. A single project without a workspace works, which is why it went unnoticed.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 In a workspace project, Expand in a document or decision side panel opens that record's full page
- [x] #2 On the workspace's own document and decision pages, Expand opens the record's full page
- [x] #3 In a project without a workspace, Expand still opens the full page
- [x] #4 A regression test opens the panel inside a project's page base and checks the Expand address
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Use router-relative Expand targets and verify document and decision addresses with and without a router base.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Expand uses a router-relative address. The workspace and project regressions failed before the fix. All six editor and panel tests, type checks, Biome and code hygiene passed.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Expand uses a router-relative address. The workspace and project regressions failed before the fix. All six editor and panel tests, type checks, Biome and code hygiene passed.
<!-- SECTION:FINAL_SUMMARY:END -->
