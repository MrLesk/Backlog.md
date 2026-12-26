---
id: BACK-1160
title: Keep a selected batch together on a same-status lane move
status: Done
assignee:
  - '@codex'
created_date: '2026-12-26T19:00:10Z'
updated_date: '2026-12-26T19:02:21Z'
field_updated_at:
  status: '2026-12-26T19:02:21.805Z'
  content: '2026-12-26T19:02:21.805Z'
labels: []
dependencies: []
references:
  - src/test/core-move-tasks-to-status.test.ts
  - src/web/components/Board.tsx
modified_files:
  - src/core/backlog.ts
  - src/test/core-move-tasks-to-status.test.ts
type: bug
ordinal: 700000
workflow_history:
  - at: '2026-12-26T19:00:13Z'
    status: In Progress
  - at: '2026-12-26T19:02:21Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Moving several selected cards between milestone lanes in one status kept their old ordinal gaps. The destination mixed them into its previous cards.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 A multi-card drop to another milestone in the same column appends the batch in its original order.
- [x] #2 Existing ordering in other lanes and status changes remain correct.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Reproduce the interleaved ordinals from the audit in the existing move tests. Use the existing destination ordering for a lane change. Verify the resulting files and rendered order.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Reproduced the 1, 2, 3, 4 interleaving before the fix. After the move the destination is 2, 4, 1, 3. All 29 core move tests and 33 server tests passed, with types, lint and code hygiene.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Treat a selected batch arriving from another milestone as new to that lane. Single-card and existing status-only moves keep their previous ordering rules.
<!-- SECTION:FINAL_SUMMARY:END -->
