---
id: BACK-1039
title: Cancel the promote-to-decision form with Escape
status: To Do
assignee: []
created_date: '2026-12-15T22:23:27Z'
labels: []
dependencies: []
references:
  - src/web/components/QuestionDecision.tsx
type: bug
ordinal: 618000
workflow_history:
  - at: '2026-12-15T22:23:28Z'
    status: To Do
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
When someone promotes a task answer to a project decision in the browser, pressing Escape in the inline form closes the whole task panel and discards the edited title and decision without asking. Escape cancels other inline editors in the web UI, such as the decision editor and quick add, so people expect the same here. Only the draft edits are lost, but the panel closing is unexpected.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Escape in the promote form closes only the form and leaves the task panel open
- [ ] #2 After Escape, focus returns to the Promote to project decision button, as after Cancel
- [ ] #3 Escape does nothing while the decision is being created
- [ ] #4 A regression test covers Escape in the promote form
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 bun run check:types passes when TypeScript touched
- [ ] #2 bun run check . passes when formatting/linting touched
- [ ] #3 bun test (or scoped test) passes
<!-- DOD:END -->
