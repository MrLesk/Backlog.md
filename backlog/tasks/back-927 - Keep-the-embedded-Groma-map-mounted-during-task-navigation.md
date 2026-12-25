---
id: BACK-927
title: Keep the embedded Groma map mounted during task navigation
status: Done
assignee:
  - '@codex'
created_date: '2026-12-11T23:11:37Z'
updated_date: '2026-12-11T23:19:41Z'
labels: []
dependencies: []
references:
  - src/web/components/ArchitecturePage.tsx
  - src/web/components/WorkspacePage.tsx
modified_files:
  - src/test/web-groma-architecture.test.tsx
  - src/web/components/WorkspacePage.tsx
  - src/web/components/ArchitecturePage.tsx
type: bug
ordinal: 507000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Opening a Backlog task over the architecture map and expanding it in a workspace removes the map. Closing the task reloads Groma and loses the current zoom, position and selection.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Opening, expanding and closing a task over the map keeps the same Groma frame, position and zoom in a workspace and a single project.
- [x] #2 Links to architecture elements can still focus their target.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Reproduce opening and expanding a task over the Orbit Cloud map.
2. Cover the frame and its source across navigation in a regression test. Use the background page for workspace rendering and the element query.
3. Verify focused tests, types and lint. Check the combined and project maps in a browser and confirm explicit architecture links still focus.

4. Use the same close behavior for Backlog and embedded Groma, including a task opened from a shared address. Test closing separately from an explicit element link.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
The regression test failed when expansion removed the frame and again when only the page stayed mounted but its source changed. It now checks the same map document through open, expand and close. A second check reproduced the unwanted focus request on closing a shared panel and distinguishes it from following an element link.

Browser checks with STORE-1 kept the Tasks tab and identical pin positions on the Orbit Cloud (1411%), Orbit Commerce (875%) and Storefront Web (720%) maps. The shared panel closed at 2205%. An explicit component reference still focused Saved Wishlist Drawer. Verified the preview and clean build. Type checks, Biome and 60 focused tests passed on both the staged code and the working copy. Code hygiene found no remaining issues in changed lines.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Use the page beneath a task for the workspace map and its element selection. Closing a task now returns to the live map, including a task opened from a shared address. Explicit element links still focus their target. Verified in the browser and with focused regression tests.
<!-- SECTION:FINAL_SUMMARY:END -->
