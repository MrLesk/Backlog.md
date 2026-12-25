---
id: BACK-1102
title: Show acceptance criteria progress and priority in browser task Flow
status: Done
assignee:
  - '@codex'
created_date: '2026-12-21T19:42:54Z'
updated_date: '2026-12-21T19:46:49Z'
field_updated_at:
  status: '2026-12-21T19:46:49.945Z'
  content: '2026-12-21T19:46:49.945Z'
labels: []
dependencies: []
references:
  - src/web/components/TaskFlowView.tsx
  - src/web/styles/task-flow.css
modified_files:
  - src/test/web-tasks-page.test.tsx
  - src/test/web-workspace-overview.test.tsx
  - src/web/components/TaskFlowView.tsx
  - src/web/styles/task-flow.css
  - src/web/components/AcceptanceCriteriaProgress.tsx
type: enhancement
ordinal: 679000
workflow_history:
  - at: '2026-12-21T19:42:56Z'
    status: To Do
  - at: '2026-12-21T19:43:05Z'
    from: To Do
    status: In Progress
  - at: '2026-12-21T19:46:49Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
People following a dependency chain need to see how far blockers have progressed, which ready tasks have higher priority and who can help, without opening every task.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Flow cards and compact workspace rows use task list progress counts, including filtered prerequisites, and omit progress for tasks without criteria or with ambiguous IDs.
- [x] #2 Show configured priority when set and make the selected task’s assignees available without crowding the graph.
- [x] #3 Keep titles, dependency paths, blocker navigation and narrow layouts readable on a branching graph.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Match each unambiguous Flow node to its existing task in the current project, including prerequisites outside the filter. Reuse the list’s progress ring and configured priority bars for cards and compact rows.
2. Keep the two-line title and connections visible. Show the selected task’s assignees and open questions in its detail panel where people follow blockers.
3. Extend the browser tests for filtered blockers and independent workspace rows. Check a branching graph at desktop and narrow widths, then run types, lint, focused tests and review.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
The milestone and workspace tests failed on the previous Flow. They now verify progress from server rows and full tasks, shared IDs across projects, and selection of a filtered blocker. A separate case verifies ambiguous IDs show no progress or owner. All 104 focused browser tests passed across Tasks, workspace overview and task details. Type checks, lint, Biome and the native build passed. Code hygiene found no remaining issues on changed lines. Reviewed CSS manually.

Checked the built app in Chrome at 1512×960 and 390×844 with 11 checkout tasks over five columns, including forks, joins and independent tasks. Verified cards fit, the search filter kept seven outside prerequisites, Show blocker moved keyboard focus, and the accessible name read 2 of 3 acceptance criteria checked. Priority informs the existing recommendation. Assignees and open questions help follow up on blockers. Tags, dates and branch names stay in the list to preserve title space.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Flow uses the list’s progress and configured priority indicators. Tasks without criteria omit the ring. Selecting a card shows its assignees and open question count. The graph keeps its existing card size, routes and readiness rules.
<!-- SECTION:FINAL_SUMMARY:END -->
