---
id: BACK-1105
title: Expose openQuestionCount in compact task JSON output
status: Done
assignee:
  - '@codex'
created_date: '2026-12-21T19:45:39Z'
updated_date: '2026-12-21T19:47:18Z'
field_updated_at:
  status: '2026-12-21T19:47:18.083Z'
  content: '2026-12-21T19:47:18.083Z'
labels: []
dependencies: []
references:
  - https://github.com/MrLesk/Backlog.md/issues/1354
  - output-formats
modified_files:
  - src/test/cli-json-output.test.ts
  - src/formatters/json-output.ts
  - CLI-INSTRUCTIONS.md
ordinal: 679000
workflow_history:
  - at: '2026-12-21T19:45:43Z'
    status: To Do
  - at: '2026-12-21T19:46:00Z'
    from: To Do
    status: In Progress
  - at: '2026-12-21T19:47:18Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Scripts can see whether a task needs feedback, but must fetch each task separately to count unanswered questions.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Task list and search JSON include openQuestionCount for each task, counting only unanswered questions and returning zero when none are open.
- [x] #2 needsFeedback is true exactly when the count is positive. Task view shares these fields and draft lists omit both.
- [x] #3 The CLI JSON contract documents the count and CLI tests verify it without a schema version change.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Extend the CLI JSON tests to check the count before and after answers, including search results and draft omissions.
2. Use the existing openQuestionCount helper once per task summary and derive needsFeedback from the count. Keep schema version 2.
3. Document the field and verify the CLI output, types and lint checks.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
The new CLI assertions failed on the missing count before the change. All 19 CLI JSON tests now pass, including counts of 0, 2 and 1, agreement after an answer, and draft omissions. Workspace row and JSON filter comparisons passed. bun run check:types and bun run check . passed. Code hygiene found no issues on changed lines.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Task list, search and view JSON now include openQuestionCount so scripts can count unanswered questions without extra task reads. The shared formatter uses the existing count to set needsFeedback. Schema version 2 and draft output stay unchanged. Documented the field and verified CLI and workspace results.
<!-- SECTION:FINAL_SUMMARY:END -->
