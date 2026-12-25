---
id: BACK-952
title: Keep the Flow milestone picker visible when no tasks match
status: Done
assignee:
  - '@codex'
created_date: '2026-12-12T22:41:41Z'
updated_date: '2026-12-12T22:43:33Z'
labels: []
dependencies: []
references:
  - src/web/components/TasksPage.tsx
  - src/web/components/TaskFlowView.tsx
modified_files:
  - src/test/web-tasks-page.test.tsx
  - src/web/components/TasksPage.tsx
  - src/web/components/TaskFlowView.tsx
type: bug
ordinal: 532000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
When every task has a milestone, choosing No milestone hides the picker along with the empty results. People lose the control they just used and may clear other filters to recover.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The Flow milestone picker and its current value stay visible when the filters match no tasks, with one clear empty message.
- [x] #2 Choosing All or a named milestone there restores matching tasks and keeps the remaining filters.
- [x] #3 List and Board keep their existing empty results behavior.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
- [x] #4 Verify the empty selection and recovery in the running browser playground.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Reproduce the disappearing control with another filter active and add a browser regression test.
2. Keep the Flow header visible and show a single empty message below it. Preserve List and Board behavior.
3. Run focused browser checks, rebuild and verify changing the milestone in Storefront without clearing the other filters.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Reproduced the hidden picker in Storefront and with a failing browser test. The regression test now restores tasks with the assignee filter still active. The existing List and Board empty results test passes. In the rebuilt playground, reloading No milestone kept the picker visible. All restored four open tasks. Choosing Spring Storefront Refresh with Wishlist still in search restored only STORE-1 and kept keyboard focus on the picker.

Type checks, Biome, the build and 93 browser tests passed. The codehygiene review found no issues on the changed lines.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Flow shows an empty message below its milestone picker. Users can change the milestone without clearing other filters. Verified with the regression test and in the Storefront playground.
<!-- SECTION:FINAL_SUMMARY:END -->
