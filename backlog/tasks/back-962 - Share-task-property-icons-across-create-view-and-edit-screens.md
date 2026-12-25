---
id: BACK-962
title: Share task property icons across create, view and edit screens
status: Done
assignee:
  - '@codex'
created_date: '2026-12-13T17:34:42Z'
updated_date: '2026-12-13T17:38:42Z'
field_updated_at:
  status: '2026-12-13T17:38:42.062Z'
  content: '2026-12-13T17:38:42.062Z'
labels: []
dependencies: []
references:
  - src/web/components/TaskProperties.tsx
  - src/web/components/ui/icons.tsx
modified_files:
  - src/web/components/ui/icons.tsx
  - src/web/components/TaskProperties.tsx
  - src/web/components/TaskBranch.tsx
  - src/web/components/TaskDetails.tsx
  - src/web/components/SideNavigation.tsx
  - src/web/components/TaskCard.tsx
  - src/web/styles/source.css
type: enhancement
ordinal: 542000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The task property labels are text only. Shared visual cues let people spot the same field when moving between a task panel, its full page and the map.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 All eight standard task properties have distinct icons next to their labels. Parent and branch have icons when present.
- [x] #2 Task creation, reading and editing use the same shared icons, including the full page and the Groma panel.
- [x] #3 Preserve readable labels, current values, keyboard behavior and accessible names on wide and narrow layouts.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Put the task field icons in the shared UI library and reuse the calendar, milestone and branch artwork where it already appears.
2. Render each icon beside its translated label through the common property row. Keep status and priority values and editing behavior intact.
3. Check creating, viewing and editing in the side panel, full page and map. Verify narrow widths, keyboard interaction, types, Biome and browser tests.
<!-- SECTION:PLAN:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
All ten task properties now take their label and icon from the same field key across create, view and edit. Calendar, milestone and branch icons are shared with the board, navigation and task views. Compact panels switch to one column before the date is clipped. Checked all ten icons, keyboard dismissal, subtask links and a read-only branch fixture in Chromium and WebKit, including 320px screens, the full task page and the Groma panel. Types, Biome, the build and 249 browser DOM tests passed.
<!-- SECTION:FINAL_SUMMARY:END -->
