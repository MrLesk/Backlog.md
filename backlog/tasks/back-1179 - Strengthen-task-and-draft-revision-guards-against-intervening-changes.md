---
id: BACK-1179
title: Strengthen task and draft revision guards against intervening changes
status: Done
assignee:
  - '@MrLesk'
created_date: '2026-12-29T22:21:40Z'
updated_date: '2026-12-29T22:23:36Z'
field_updated_at:
  status: '2026-12-29T22:23:36.993Z'
  content: '2026-12-29T22:23:36.993Z'
labels: []
dependencies: []
ordinal: 712000
workflow_history:
  - at: '2026-12-29T22:21:45Z'
    status: To Do
  - at: '2026-12-29T22:23:36Z'
    from: To Do
    status: Done
    checked: {ac: [1, 2, 3, 4], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Incorporate per-field change markers into taskRevision() and stamp field_updated_at on draft edits so intervening A -> B -> A changes invalidate stale --revision values while genuine no-op edits and board reorders keep the revision unchanged.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Task status, assignee, label, and content A -> B -> A edits invalidate earlier revisions
- [x] #2 Draft edits stamp field_updated_at so draft A -> B -> A edits invalidate earlier revisions
- [x] #3 Genuine no-op edits, board ordinal reorders, and multi-branch task reads preserve revision consistency
- [x] #4 Revision contract documentation and regression tests are updated
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Included per-field change markers (field_updated_at) in taskRevision() and extracted stampFieldChanges() so draft edits also stamp field_updated_at. Updated CLI-INSTRUCTIONS.md and added regression tests for task and draft A -> B -> A invalidation and no-op/ordinal preservation. Verified with check:types, Biome, 147 focused tests passing, and build.
<!-- SECTION:FINAL_SUMMARY:END -->
