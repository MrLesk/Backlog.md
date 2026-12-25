---
id: BACK-841
title: Preserve archived milestone assignments when filtering web tasks
status: Done
assignee:
  - '@codex'
created_date: '2026-11-29T21:58:00Z'
updated_date: '2026-11-29T22:02:00Z'
labels:
  - web
dependencies: []
references:
  - src/web/App.tsx
  - src/web/components/TasksPage.tsx
  - src/web/lib/lanes.ts
modified_files:
  - src/test/web-in-place-refresh.test.tsx
  - src/web/App.tsx
  - src/web/lib/lanes.ts
  - src/web/components/Board.tsx
  - src/web/components/TasksPage.tsx
  - src/web/components/TaskFilterPanel.tsx
type: bug
ordinal: 438000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
A task can still belong to an archived milestone. A saved milestone filter currently misses it in the web app, while No milestone includes it. BACK-829 requires List and Board to filter with the same meaning as the canonical task list.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 List and Board find the assigned task when a saved filter names its archived milestone, including after the milestone is archived while the page is open.
- [x] #2 No milestone shows only tasks with no assignment. Archived milestones stay out of active picker options and milestone lanes retain their existing grouping and move behavior.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Reproduce full-app filter results before and after a milestone archive, on List and Board.
2. Keep stored task assignments intact through initial loading and live refresh. Leave archived choices out of the active picker and use lane membership when grouping, toggling or comparing drops.
3. Run the regression, focused filter and lane tests, type check and Biome, then check both routes in Chrome on an isolated project.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Chrome exposed a second effect of the same saved filter: after archival the native picker falsely selected All, so choosing All did nothing. Keep its current value selected and hidden from the active options, which allows clearing it directly.

The App integration test failed on both layouts before the fix, losing the assigned task on a live archive. The native picker regression also failed on both layouts with an empty selected value. Both pass now. In Chrome on an isolated live project, both saved filters survived a reload and an external archive, No milestone excluded the assigned task, and choosing All directly or with native keyboard type-ahead cleared the filter. Stored lane mode still grouped both tasks under Unassigned, the lane toggle stayed disabled with no active assignments, and dropping a two-card selection back in place sent no move request. Type check, Biome and the focused CLI, List, Board, lane, refresh and task-page suites passed.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
The web task store keeps the milestone assignment from each task. List and Board now match archived milestone filters consistently with the CLI. The picker and board lanes apply their own active-milestone rules. An archived filter can be cleared with the native picker. Covered by an App regression and a live Chrome walkthrough.
<!-- SECTION:FINAL_SUMMARY:END -->
