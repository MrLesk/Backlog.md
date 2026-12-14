---
id: BACK-995
title: Keep task property values readable in a narrow map panel
status: Done
assignee:
  - '@codex'
created_date: '2026-12-14T20:50:31Z'
updated_date: '2026-12-14T20:59:47Z'
field_updated_at:
  status: '2026-12-14T20:59:47.861Z'
  content: '2026-12-14T20:59:47.861Z'
labels: []
dependencies: []
references:
  - src/web/components/TaskProperties.tsx
  - task-details
  - src/web/components/ui/SelectPopover.tsx
  - src/web/components/TaskPageLayout.tsx
  - src/web/styles/architecture.css
modified_files:
  - src/web/components/TaskProperties.tsx
  - src/web/components/ui/SelectPopover.tsx
  - src/web/components/TaskPageLayout.tsx
  - src/web/styles/architecture.css
  - src/test/web-groma-architecture.test.tsx
type: bug
ordinal: 574000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
At 320 CSS pixels the embedded task reader breaks the word Medium across two lines. The fixed label column leaves too little room for the priority and its menu.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The task reader on a 320 pixel phone shows the priority and other fields without splitting short words or clipping the controls.
- [x] #2 When space allows, labels and values keep their existing side-by-side layout.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Check the property grid at its minimum width and keep its existing two-column layout where it fits.
2. Stack each label above its control only when the grid has less room.
3. Check in Chrome at 320 pixels and wider and run the task panel tests and source checks.

4. Measure menu space inside the scrollable task area. On short maps let the title scroll with the contents so task actions remain available.

5. Exercise the short task dock in the embedded workspace navigation test, including title scrolling and the return to the same map.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
In Chrome at 320 by 568 the browser window had space above Status but the task body did not. The header covered To Do and In Progress. At 667 by 350 the pinned title left just 33 pixels for task content.

AC 1. In Chrome, opened Storefront Web STORE-1 from the architecture map. At 320 by 568, Medium fits on one line. All three statuses are visible and priority options are reachable. On a 667 by 350 map the title scrolls with the task and the actions stay pinned. End reached the last status and Escape left the task open.
AC 2. At 390 by 768 the property labels were beside their values. Checked the picker in the full page as well. bun run check:types, bun run check and 80 tests for task navigation, demotion, unsaved changes and UI controls passed. Code Hygiene reported no findings on changed lines.

The separate embedded navigation suite exposed a missing ResizeObserver in its simulated browser. The fixture now reports a short dock like the one checked in Chrome, restores the browser globals afterwards and verifies that the title is in the task scroll area before expansion. The ten map navigation tests, types and Biome pass. No changes were needed in the app.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Task properties fit narrow map panels and the picker measures the visible scroll area. Chrome checks covered phone, landscape and full-page navigation. The task suites and the embedded navigation regression pass.
<!-- SECTION:FINAL_SUMMARY:END -->
