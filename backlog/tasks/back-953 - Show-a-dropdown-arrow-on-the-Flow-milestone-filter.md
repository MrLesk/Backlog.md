---
id: BACK-953
title: Show a dropdown arrow on the Flow milestone filter
status: Done
assignee:
  - '@codex'
created_date: '2026-12-12T22:53:16Z'
updated_date: '2026-12-12T22:55:03Z'
labels: []
dependencies: []
references:
  - src/web/components/TaskFilterPanel.tsx
modified_files:
  - src/web/components/TaskFilterPanel.tsx
type: bug
ordinal: 533000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The milestone filter looks like a static label and value, so people can miss that it opens a menu.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The milestone field shows the standard dropdown arrow beside its selection and the arrow turns when the menu opens.
- [x] #2 All, No milestone and named milestones remain selectable with the mouse and keyboard.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
- [x] #4 Check the closed and open picker in the Storefront playground.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Enable the existing arrow on the shared single-choice task filter. Keep the value aligned next to it.
2. Check the browser tests and the open and closed states in the rebuilt playground, including keyboard selection.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Verified the arrow points down when closed and up when open. Used both the mouse and keyboard to choose All, No milestone and Spring Storefront Refresh in the rebuilt Storefront playground. Checked the shared filter panel. Type checks, Biome, the build and all 40 task page tests passed. No codehygiene findings.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Enabled the existing dropdown arrow on the single-choice task filters and kept the selected value next to it. This makes the milestone menu visible even when no tasks match.
<!-- SECTION:FINAL_SUMMARY:END -->
