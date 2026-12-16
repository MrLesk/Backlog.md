---
id: BACK-1064
title: >-
  Show the milestone name from the task detail in the terminal UI and the
  browser
status: Done
assignee:
  - '@codex'
created_date: '2026-12-15T22:57:21Z'
updated_date: '2026-12-16T07:54:58Z'
field_updated_at:
  status: '2026-12-16T07:54:58.976Z'
  assignee: '2026-12-16T07:52:45.444Z'
  content: '2026-12-16T07:54:58.977Z'
labels: []
dependencies:
  - BACK-1022
references:
  - src/ui/task-viewer-with-search.ts
  - src/web/components/TaskProperties.tsx
modified_files:
  - src/core/task-detail.ts
  - src/web/lib/api.ts
  - src/ui/task-viewer-with-search.ts
  - src/ui/board.ts
  - src/web/components/TaskProperties.tsx
type: enhancement
ordinal: 643000
workflow_history:
  - at: '2026-12-15T22:57:25Z'
    status: To Do
  - at: '2026-12-16T07:52:45Z'
    from: To Do
    status: In Progress
  - at: '2026-12-16T07:54:58Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Since BACK-1022, core resolves a task's milestone once and puts it on the task detail as resolvedMilestone, and plain task view prints it. The terminal task viewer and the browser task properties still work out the milestone name with their own code, so a change to the rule has to be made in three places and an ambiguous stored value can show differently in each. Derived values are computed once in core and the interfaces only display them. The browser part edits a file that the web motion work in progress (BACK-920) is changing, so start after that lands.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The terminal task viewer and the browser show a task's milestone from the task detail's resolvedMilestone and do not resolve the stored value themselves.
- [x] #2 A task whose milestone matches no milestone file shows the stored value in both, as plain task view does.
- [x] #3 Choosing a milestone for a task in the terminal UI and the browser works as before.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Resolve the milestone once in core for saved, in-memory and published task details. Render the returned milestone or the stored value. Keep the existing selection choices.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Core builds the same resolved milestone for in-memory details, static browser snapshots and file reads. The viewers use its title, retain the original value if unresolved, and keep ID-based selections. Types, Biome, affected browser and terminal suites and hygiene passed. The separate draft-inclusive pulse expectation was corrected in BACK-1033.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Core builds the same resolved milestone for in-memory details, static browser snapshots and file reads. The viewers use its title, retain the original value if unresolved, and keep ID-based selections. Types, Biome, affected browser and terminal suites and hygiene passed. The separate draft-inclusive pulse expectation was corrected in BACK-1033.
<!-- SECTION:FINAL_SUMMARY:END -->
