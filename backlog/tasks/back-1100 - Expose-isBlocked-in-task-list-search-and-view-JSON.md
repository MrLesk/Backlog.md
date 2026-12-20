---
id: BACK-1100
title: Expose isBlocked in task list, search and view JSON
status: Done
assignee:
  - '@codex'
created_date: '2026-12-20T23:01:03Z'
updated_date: '2026-12-20T23:03:07Z'
field_updated_at:
  content: '2026-12-20T23:03:07.712Z'
  status: '2026-12-20T23:03:07.712Z'
labels: []
dependencies: []
references:
  - https://github.com/MrLesk/Backlog.md/issues/1350
  - output-formats
modified_files:
  - src/test/cli-json-output.test.ts
  - src/test/cli-task-list.test.ts
  - src/formatters/json-output.ts
  - CLI-INSTRUCTIONS.md
type: enhancement
ordinal: 678000
workflow_history:
  - at: '2026-12-20T23:01:05Z'
    status: In Progress
  - at: '2026-12-20T23:03:07Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3], dod: [1, 2]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
CLI users need to tell a task waiting on dependencies from work already in progress. Both can have isReady set to false. The shared task list model already computes the answer.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Task list, task search results and task view expose the existing isBlocked boolean in schema version 2. Task view agrees with its nested readiness object.
- [x] #2 Unblocked work in progress has both flags false. Missing or unfinished dependencies are reflected even when a filter hides them. Draft rows and non-task search results stay unchanged.
- [x] #3 Document the two flags and verify project and workspace JSON.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types and bun run check pass
- [x] #2 Focused CLI tests pass
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Check the existing readiness model and add coverage to the CLI JSON tests.
2. Return isBlocked in the shared task summary formatter and explain it in the CLI JSON contract.
3. Check project and workspace output and run type and lint checks.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Four CLI checks failed on the missing key before the change. All 78 tests passed across cli-json-output, cli-task-list, workspace-list and cli-json-watch after it. The filtered case covers a completed dependency outside the list and an unfinished blocker. Type, lint and formatting checks passed.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Task JSON now includes isBlocked alongside isReady for list, search and view. It uses the existing readiness result, including on filtered and workspace reads. No extra reads or schema version change are needed.
<!-- SECTION:FINAL_SUMMARY:END -->
