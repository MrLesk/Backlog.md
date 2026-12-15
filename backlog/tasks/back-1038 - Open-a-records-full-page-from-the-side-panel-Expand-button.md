---
id: BACK-1038
title: Open a record's full page from the side panel Expand button
status: To Do
assignee: []
created_date: '2026-12-15T22:23:25Z'
labels: []
dependencies: []
references:
  - src/web/components/RecordInspectPanel.tsx
type: bug
ordinal: 617000
workflow_history:
  - at: '2026-12-15T22:23:27Z'
    status: To Do
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
In any workspace project, and on the workspace's own document and decision pages, Expand in the record side panel opens an address with the project path twice and shows a blank page that a reload does not fix. The panel is how people read linked documents and decisions, and Expand is its only way to the full page. A single project without a workspace works, which is why it went unnoticed.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 In a workspace project, Expand in a document or decision side panel opens that record's full page
- [ ] #2 On the workspace's own document and decision pages, Expand opens the record's full page
- [ ] #3 In a project without a workspace, Expand still opens the full page
- [ ] #4 A regression test opens the panel inside a project's page base and checks the Expand address
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 bun run check:types passes when TypeScript touched
- [ ] #2 bun run check . passes when formatting/linting touched
- [ ] #3 bun test (or scoped test) passes
<!-- DOD:END -->
