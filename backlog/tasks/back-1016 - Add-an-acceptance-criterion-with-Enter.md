---
id: BACK-1016
title: Add an acceptance criterion with Enter
status: To Do
assignee: []
created_date: '2026-12-15T21:52:32Z'
labels: []
dependencies: []
references:
  - src/web/components/AcceptanceCriteriaEditor.tsx
type: bug
ordinal: 595000
workflow_history:
  - at: '2026-12-15T21:52:33Z'
    status: To Do
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
In the browser's task editor a person types into "New criterion" and presses Enter. Instead of adding the criterion the editor shows "Acceptance criteria must be a single line." The text is one line, so the message is wrong for what the person did. Only the Add button works. Other entry fields of the task editor add on Enter.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Enter in the "New criterion" field adds the typed text as a new criterion, empties the field and keeps focus in it.
- [ ] #2 Enter in an empty "New criterion" field adds nothing and shows no error.
- [ ] #3 Enter that confirms an input method composition adds nothing.
- [ ] #4 Pasting text with line breaks is still refused with the one-line message and the typed text stays.
- [ ] #5 Enter inside an existing criterion still shows the one-line message and does not split it.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 bun run check:types passes when TypeScript touched
- [ ] #2 bun run check . passes when formatting/linting touched
- [ ] #3 bun test (or scoped test) passes
<!-- DOD:END -->
