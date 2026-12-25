---
id: BACK-1037
title: Hide the empty Tasks without milestone row in the terminal Milestones tab
status: Done
assignee:
  - '@claude'
created_date: '2026-12-15T22:23:24Z'
updated_date: '2026-12-16T00:20:45Z'
field_updated_at:
  status: '2026-12-16T00:17:56.740Z'
  assignee: '2026-12-16T00:08:45.505Z'
  content: '2026-12-16T00:20:45.417Z'
labels: []
dependencies: []
references:
  - src/ui/views/milestones-view.ts
modified_files:
  - src/test/tui-app-shell.test.ts
  - src/ui/views/milestones-view.ts
  - src/core/milestone-lifecycle.ts
  - src/core/milestones.ts
  - src/web/utils/milestones.ts
  - src/web/components/MilestonesPage.tsx
type: bug
ordinal: 616000
workflow_history:
  - at: '2026-12-15T22:23:25Z'
    status: To Do
  - at: '2026-12-16T00:08:45Z'
    from: To Do
    status: In Progress
  - at: '2026-12-16T00:17:51Z'
    checked: {ac: [1, 2, 3, 4], dod: [1, 2, 3]}
  - at: '2026-12-16T00:17:56Z'
    from: In Progress
    status: Done
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
When every task has a milestone, the terminal Milestones tab still lists 'Tasks without milestone (0/0)' first and selects it, so the person lands on an empty row and the pane title counts one milestone too many. The browser already hides this group when it has no tasks.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 When no task lacks a milestone, the Milestones tab does not list Tasks without milestone and selects the first milestone.
- [x] #2 When some task has no milestone, the row still appears first.
- [x] #3 The pane title counts only the rows listed.
- [x] #4 Terminal and browser follow the same rule for this group.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Add listsNoMilestoneBucket(bucket) in src/core/milestone-lifecycle.ts next to buildMilestoneBuckets: the group for tasks without a milestone is listed only while it holds at least one task, finished tasks included. Re-export it through src/core/milestones.ts (terminal) and src/web/utils/milestones.ts (browser), as the other milestone helpers are.
2. src/ui/views/milestones-view.ts reload(): the Active view lists the no-milestone bucket only when listsNoMilestoneBucket says so. The pane title and select(0) already follow the listed entries, so the first milestone gets selected and the count drops.
3. src/web/components/MilestonesPage.tsx: use the predicate for the non-search part of listsNoMilestoneGroup; the search branch stays a browser-only rule about search results. Nothing else in the file changes.
4. Leave buildMilestoneBuckets and the CLI unchanged. Report how the CLI treats the group (milestone list never lists it).
5. Add one headless shell test in its own describe block in src/test/tui-app-shell.test.ts: all tasks on a milestone, then a finished task without one after a tab switch.
6. Run check:types, check, the shell tests and the web Milestones page tests, the full suite, codehygiene.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
The rule lives in one core function, listsNoMilestoneBucket in src/core/milestone-lifecycle.ts. The terminal Active view and the browser Milestones page (outside search) both call it. The browser search branch keeps its own rule (only groups with matching unfinished tasks). Completed and Archived views never listed the row and are unchanged.
CLI: `backlog milestone list` never lists a no-milestone group, and its Active count and the browser header count cover milestones only. The terminal pane title counts the rows it lists, as criterion 3 asks, so it still includes the row while it is shown. Not changed here.
Regression test failed before the fix (pane read Milestones (2) with the empty row selected) and passes after it.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
The terminal Milestones tab now lists Tasks without milestone in its Active view only while some task has no milestone. When every task has a milestone, the first milestone is selected and the pane title counts only the listed milestones.

Change: the rule is one core predicate, listsNoMilestoneBucket in src/core/milestone-lifecycle.ts, called by the terminal view (src/ui/views/milestones-view.ts) and by the browser Milestones page outside search (src/web/components/MilestonesPage.tsx, one line plus its import). Browser behaviour is unchanged; buildMilestoneBuckets and the CLI are unchanged.

Verification: new shell test in src/test/tui-app-shell.test.ts (own describe block "Milestones tab row for tasks without a milestone") failed before the fix and passes after it; it covers all tasks on a milestone (no row, Milestones (1), milestone details shown) and a finished task without one (row listed first, Milestones (2)). src/test/web-task-detail-deeplink.test.tsx, which renders the browser Milestones page, passes. bun run check:types and bun run check . pass.

Note: the CLI milestone list never shows this group and the browser header counts milestones only, while the terminal pane title counts listed rows as criterion 3 asks.
<!-- SECTION:FINAL_SUMMARY:END -->
