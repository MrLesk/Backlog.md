---
id: BACK-925
title: Show Backlog tasks in the Groma details panel on the architecture map
status: Done
assignee:
  - '@codex'
created_date: '2026-12-11T22:45:16Z'
updated_date: '2026-12-11T22:56:19Z'
labels: []
dependencies: []
references:
  - src/web/components/ArchitecturePage.tsx
modified_files:
  - src/test/web-groma-architecture.test.tsx
  - src/web/components/ArchitecturePage.tsx
  - src/web/components/Layout.tsx
  - src/web/components/TaskPageLayout.tsx
  - src/web/styles/source.css
  - src/web/styles/architecture.css
type: enhancement
ordinal: 505000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Opening a task from the embedded map currently covers the header and much of the map. Show the real task in the details area below the Groma header.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 On the architecture map the Backlog task fits the space of the Groma details panel and leaves the header and the rest of the map visible.
- [x] #2 Existing task actions, expand and close work. Ordinary Backlog task layouts are unchanged.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Use the actual Groma details area for the existing task panel in embedded maps. Leave the regular task panel and expanded page alone.
2. Keep the underlying view when returning to the map. A direct element link should still select its target.
3. Existing navigation coverage checks link replay, not returning from a row. Check that Back does not reset a component and verify real dimensions, controls, close and expansion in the browser.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Reproduced the STORE-1 jump and overlay on the Orbit Cloud map. Measured the same Groma dock and task bounds (360 by 616 at 1280 by 720) with the header clear and the pin unchanged. Verified nested and repository maps, light and dark themes, resizing, and narrow layouts. Removed a viewport minimum that clipped the panel below project breadcrumbs.

The navigation test failed when closing reset the Tasks tab. The single-project router also masked direct link navigation, so the final implementation checks the actual history entry. Verified Close, Escape, Edit and Cancel, Expand, the file reader and explicit architecture links in the browser. Type checks, Biome, 59 focused web tests and builds passed on the staged changes and on the local UI. Simplified the header controls after code hygiene review.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
The live Backlog task now takes the place of the Groma details panel. Closing from the component returns to the same Tasks tab while an explicit link opens the element. Verified in the combined workspace, nested and single-repository maps and the normal task navigation tests.
<!-- SECTION:FINAL_SUMMARY:END -->
