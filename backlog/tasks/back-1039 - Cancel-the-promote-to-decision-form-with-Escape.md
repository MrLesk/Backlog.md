---
id: BACK-1039
title: Cancel the promote-to-decision form with Escape
status: Done
assignee:
  - '@codex'
created_date: '2026-12-15T22:23:27Z'
updated_date: '2026-12-16T07:28:32Z'
field_updated_at:
  status: '2026-12-16T07:28:32.513Z'
  assignee: '2026-12-16T07:26:10.242Z'
  content: '2026-12-16T07:28:32.513Z'
labels: []
dependencies: []
references:
  - src/web/components/QuestionDecision.tsx
modified_files:
  - src/test/web-task-detail-deeplink.test.tsx
  - src/web/components/QuestionDecision.tsx
type: bug
ordinal: 618000
workflow_history:
  - at: '2026-12-15T22:23:28Z'
    status: To Do
  - at: '2026-12-16T07:26:10Z'
    from: To Do
    status: In Progress
  - at: '2026-12-16T07:28:32Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3, 4], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
When someone promotes a task answer to a project decision in the browser, pressing Escape in the inline form closes the whole task panel and discards the edited title and decision without asking. Escape cancels other inline editors in the web UI, such as the decision editor and quick add, so people expect the same here. Only the draft edits are lost, but the panel closing is unexpected.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Escape in the promote form closes only the form and leaves the task panel open
- [x] #2 After Escape, focus returns to the Promote to project decision button, as after Cancel
- [x] #3 Escape does nothing while the decision is being created
- [x] #4 A regression test covers Escape in the promote form
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Consume Escape inside the promotion form, reuse Cancel and its focus return, and keep the form while saving.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Escape now cancels only the promotion and restores button focus. The saving guard keeps the form open. Verified the regression before and after the fix, 53 route tests, types and Biome.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Escape now cancels only the promotion and restores button focus. The saving guard keeps the form open. Verified the regression before and after the fix, 53 route tests, types and Biome.
<!-- SECTION:FINAL_SUMMARY:END -->
