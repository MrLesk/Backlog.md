---
id: BACK-1015
title: Ask before leaving a document or decision with unsaved edits
status: To Do
assignee: []
created_date: '2026-12-15T21:52:31Z'
labels: []
dependencies: []
references:
  - src/web/components/DocumentationDetail.tsx
  - src/web/components/DecisionEditor.tsx
  - src/web/components/WorkspaceNavigation.tsx
type: bug
ordinal: 594000
workflow_history:
  - at: '2026-12-15T21:52:32Z'
    status: To Do
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
A person edits a document or a decision in the browser and then clicks a page in the sidebar, the breadcrumb, the close control or a search result. The page changes and the edits are gone without a question. The same happens on Cancel, and on Escape in a decision. Only a reload or tab close warns, and only when body text changed. Tasks already ask before every way out of an edit. Documents and decisions should behave the same, through one shared guard.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 With unsaved edits in a document or decision, clicking any link that leaves the page (sidebar, breadcrumb, close, search result) asks before discarding, and declining keeps the editor and its text.
- [ ] #2 A change to the title, folder or status alone counts as an unsaved edit.
- [ ] #3 Cancel in a document or decision, and Escape in a decision, ask the same question when there are unsaved edits.
- [ ] #4 With no unsaved edits, links and Cancel work without a question.
- [ ] #5 The task page and the workspace All docs and All decisions links keep asking exactly once.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 bun run check:types passes when TypeScript touched
- [ ] #2 bun run check . passes when formatting/linting touched
- [ ] #3 bun test (or scoped test) passes
<!-- DOD:END -->
