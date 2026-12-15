---
id: BACK-1057
title: Keep a typed answer when Escape is pressed in the web answer box
status: To Do
assignee: []
created_date: '2026-12-15T22:31:17Z'
labels: []
dependencies: []
references:
  - src/web/components/TaskQuestions.tsx
type: bug
ordinal: 636000
workflow_history:
  - at: '2026-12-15T22:31:18Z'
    status: To Do
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
In the web task panel, a person types an answer to an open question and presses Escape. The whole panel closes and the typed answer is lost, because the answer box takes no part in the panel's Escape handling. The promote-to-decision form next to it has the same problem and is fixed by BACK-1039. This change lands after the web motion work of BACK-920, which edits the same component.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Escape in a question's answer box that holds typed text neither closes the task panel nor discards the text, following the pattern the panel already uses for other inline entry fields.
- [ ] #2 Escape in an empty answer box behaves as it does today.
- [ ] #3 Submitting and cancelling an answer work as before.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 bun run check:types passes when TypeScript touched
- [ ] #2 bun run check . passes when formatting/linting touched
- [ ] #3 bun test (or scoped test) passes
<!-- DOD:END -->
