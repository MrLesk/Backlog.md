---
id: BACK-1115
title: Add tasks dropped together at the end of their milestone lane in the browser
status: Done
assignee:
  - '@claude'
created_date: '2026-12-24T15:51:51Z'
updated_date: '2026-12-24T15:59:24Z'
field_updated_at:
  status: '2026-12-24T15:59:24.006Z'
  content: '2026-12-24T15:59:24.006Z'
labels:
  - web
dependencies:
  - BACK-1114
modified_files:
  - src/core/backlog.ts
  - src/test/core-move-tasks-to-status.test.ts
priority: medium
type: bug
ordinal: 686000
workflow_history:
  - at: '2026-12-24T15:51:56Z'
    status: In Progress
  - at: '2026-12-24T15:59:24Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
When several selected tasks are dropped into a milestone lane of the browser board, they should land at the end of the lane. Core.moveTasksToStatus looks for the tasks of that lane by the raw text of their milestone. It misses a task that stores the title of the milestone, and in the lane "No milestone" a task whose milestone is archived. The dropped tasks can then land above such tasks. The review of BACK-1114 found this, and the maintainer asked for the fix on 2026-12-24.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Tasks dropped together into a milestone lane land at its end, also when a task there stores the title of the milestone instead of its ID.
- [x] #2 Tasks dropped together into "No milestone" land at its end, also when a task there has an archived milestone.
- [x] #3 Tasks of other lanes in the same column keep their order values.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Extend the lane ordering tests in src/test/core-move-tasks-to-status.test.ts with both cases and see them fail.
2. In Core.moveTasksToStatus, let the lane rule of BACK-1114 (resolveMilestoneAfterDrop) decide which tasks stand in the target lane, so that Core has one definition of a lane.
3. Drop several tasks in the real browser board to confirm it.
<!-- SECTION:PLAN:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Tasks dropped together into a milestone lane of the browser board land at the end of the lane again. Core.moveTasksToStatus now finds the tasks of the lane with the lane rule of BACK-1114 instead of comparing the raw text of the milestone, so it also counts tasks that store the title of the milestone and, in "No milestone", tasks of an archived milestone.

A new test covers both cases and failed before the fix. In the browser board, the old version put two dropped tasks above the task in the lane, the new version puts them below it. An existing test covers that other lanes keep their order values.
<!-- SECTION:FINAL_SUMMARY:END -->
