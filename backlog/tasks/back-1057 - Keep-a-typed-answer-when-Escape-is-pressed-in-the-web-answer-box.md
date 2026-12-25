---
id: BACK-1057
title: Keep a typed answer when Escape is pressed in the web answer box
status: Done
assignee:
  - '@codex'
created_date: '2026-12-15T22:31:17Z'
updated_date: '2026-12-16T07:28:34Z'
field_updated_at:
  status: '2026-12-16T07:28:34.277Z'
  assignee: '2026-12-16T07:26:13.886Z'
  content: '2026-12-16T07:28:34.277Z'
labels: []
dependencies: []
references:
  - src/web/components/TaskQuestions.tsx
modified_files:
  - src/test/web-task-detail-deeplink.test.tsx
  - src/web/components/TaskQuestions.tsx
type: bug
ordinal: 636000
workflow_history:
  - at: '2026-12-15T22:31:18Z'
    status: To Do
  - at: '2026-12-16T07:26:13Z'
    from: To Do
    status: In Progress
  - at: '2026-12-16T07:28:34Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
In the web task panel, a person types an answer to an open question and presses Escape. The whole panel closes and the typed answer is lost, because the answer box takes no part in the panel's Escape handling. The promote-to-decision form next to it has the same problem and is fixed by BACK-1039. This change lands after the web motion work of BACK-920, which edits the same component.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Escape in a question's answer box that holds typed text neither closes the task panel nor discards the text, following the pattern the panel already uses for other inline entry fields.
- [x] #2 Escape in an empty answer box behaves as it does today.
- [x] #3 Submitting and cancelling an answer work as before.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Keep an unsent answer on Escape. Exercise the populated and empty answer box in a real task panel.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Escape preserves a typed answer and the panel. Clearing the answer restores normal Escape behavior. Verified both paths in the 53 passing route tests plus types and Biome.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Escape preserves a typed answer and the panel. Clearing the answer restores normal Escape behavior. Verified both paths in the 53 passing route tests plus types and Biome.
<!-- SECTION:FINAL_SUMMARY:END -->
