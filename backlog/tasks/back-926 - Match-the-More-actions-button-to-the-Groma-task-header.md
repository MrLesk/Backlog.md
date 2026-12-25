---
id: BACK-926
title: Match the More actions button to the Groma task header
status: Done
assignee:
  - '@codex'
created_date: '2026-12-11T23:05:54Z'
updated_date: '2026-12-11T23:07:22Z'
labels: []
dependencies: []
references:
  - src/web/components/TaskPageLayout.tsx
  - src/web/components/ActionsMenu.tsx
  - src/web/components/TaskDetails.tsx
modified_files:
  - src/web/components/ActionsMenu.tsx
  - src/web/components/TaskPageLayout.tsx
  - src/web/components/TaskDetails.tsx
type: enhancement
ordinal: 506000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
In the architecture task panel the three-dot menu is smaller and has no border, so it looks out of place between Edit and Expand.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The menu button matches the size and outline of the adjacent icon buttons on the map.
- [x] #2 The menu actions and keyboard behavior remain available and ordinary task views keep their existing controls.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Keep action availability in TaskDetails. Have the task header give More actions the same icon button styling as Expand and Close when shown on the map.
2. Run the existing task menu, navigation and Groma tests. Verify sizes, menu access and Escape in the shared preview and check the ordinary task page.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Measured More actions, Expand and Close in the Orbit Cloud architecture panel. All three are 32 by 32 with matching borders, 8 px corner radii and 6 px gaps. More actions offers Demote to draft and Archive. Escape dismissed the menu, kept the task open and returned focus to the button. The expanded task still uses the compact 24 px button. Types, Biome, 62 focused tests and builds passed on the staged changes and the local checkout. Code hygiene reported no findings in the changes.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
The architecture task header now uses matching icon controls. The menu retains its existing actions and ordinary task views keep their compact button. Verified on the shared preview and in the focused task tests.
<!-- SECTION:FINAL_SUMMARY:END -->
