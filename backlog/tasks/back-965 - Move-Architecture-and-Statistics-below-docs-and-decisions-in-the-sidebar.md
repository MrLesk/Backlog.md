---
id: BACK-965
title: Move Architecture and Statistics below docs and decisions in the sidebar
status: Done
assignee:
  - '@codex'
created_date: '2026-12-13T18:00:43Z'
updated_date: '2026-12-13T18:02:00Z'
field_updated_at:
  status: '2026-12-13T18:02:00.721Z'
  content: '2026-12-13T18:02:00.721Z'
labels: []
dependencies: []
references:
  - src/web/components/WorkspaceNavigation.tsx
  - src/web/components/SideNavigation.tsx
modified_files:
  - src/web/components/WorkspaceNavigation.tsx
  - src/web/components/SideNavigation.tsx
type: enhancement
ordinal: 545000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Architecture and Statistics interrupt the workspace links between tasks and shared records. Their position also differs between the workspace and project menus.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Architecture and Statistics follow Shared docs and Shared decisions at the workspace root and in a nested superproject.
- [x] #2 Project page links follow the same order, with Settings retaining its existing position. Visibility, links, counts and selected states stay intact.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Move the existing links in the workspace, nested superproject and project menus, preserving their destinations and visibility rules.
2. Verify visible and keyboard order on desktop and narrow screens, check the selected link and test switching between shared records.
<!-- SECTION:PLAN:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Moved Architecture and Statistics below docs and decisions in workspace and project menus. Settings stays in place. Checked desktop, collapsed and mobile sidebars, keyboard order, task counts, active pages and in-app switching between shared records in Chromium and WebKit. All 250 browser DOM tests, types, Biome and build passed.
<!-- SECTION:FINAL_SUMMARY:END -->
