---
id: BACK-1040
title: Open records from a task's property lists in the stacked panel
status: To Do
assignee: []
created_date: '2026-12-15T22:23:29Z'
labels: []
dependencies: []
references:
  - src/web/components/RecordProjects.tsx
  - src/web/components/MermaidMarkdown.tsx
type: bug
ordinal: 619000
workflow_history:
  - at: '2026-12-15T22:23:31Z'
    status: To Do
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
In a task panel, a document or decision ID in the task's text opens in a stacked side panel with a Back button, but the same record in the Decisions, Documentation or References list, or the link to a promoted decision, leaves the task for the record's full page. Two links to the same record in one panel behave differently and nothing says which is which. Records of another project keep leaving the page, because a local panel could show a different record with the same ID.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A plain click on a document or decision in a task's Decisions, Documentation or References list opens it in the stacked panel with Back to the task
- [ ] #2 A plain click on a promoted decision link opens that decision in the stacked panel
- [ ] #3 Ctrl or Cmd click on these links still opens the record's full page, and the promoted-decision address keeps its source-question check there
- [ ] #4 Records owned by another project still open their own project's page
- [ ] #5 Backlinks on a document or decision full page keep opening the record's page
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 bun run check:types passes when TypeScript touched
- [ ] #2 bun run check . passes when formatting/linting touched
- [ ] #3 bun test (or scoped test) passes
<!-- DOD:END -->
