---
id: BACK-928
title: Keep the Backlog theme visible while the Groma iframe loads
status: Done
assignee:
  - '@codex'
created_date: '2026-12-12T00:10:04Z'
updated_date: '2026-12-12T00:17:08Z'
labels: []
dependencies: []
references:
  - src/web/components/ArchitecturePage.tsx
modified_files:
  - src/test/web-groma-architecture.test.tsx
  - src/web/components/ArchitecturePage.tsx
type: bug
ordinal: 508000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
A white flash is still visible when opening the architecture map in dark mode. Groma now selects the right theme in its HTML, but the browser can display the frame before the map has styled the document.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Opening or refreshing the embedded map keeps the active Backlog background throughout the frame load.
- [x] #2 The map still opens, responds to theme changes and keeps its position when tasks open and close.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Reproduce the Safari refresh by delaying the iframe response, then pausing partway through its stylesheet.

2. Let the existing themed panel show until the requested frame loads. Keep the iframe sized for Groma and update its details dock on load.

3. Extend the workspace navigation test to check visibility before and after the load event and on return from a task. It previously checked only that the same document remained mounted.

4. Check both themes in Safari, task navigation and zoom in the preview, and run scoped tests, types and lint.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
On the same Orbit Cloud page, the Chromium preview stayed dark. Safari showed the full map area in white at about:blank and while receiving the HTML in two parts. It became dark once the map controls appeared.

Setting a background color on the iframe left both Safari stages white. Resetting color-scheme fixed the empty frame but still exposed white while the stylesheet was incomplete, even with an explicit background. Keep the existing themed panel visible until the iframe loads.

The regression test failed before the change because the iframe was already visible. All seven web-groma-architecture tests now pass. bun run check:types, bun run check and the compiled build passed. Code hygiene review found no issues on the changed lines.

On the compiled build, delayed Safari refreshes kept the same background in all 35 dark and 46 light loading samples before the map appeared. Live theme switching worked. Safari kept Saved Wishlist Drawer at 1146% on refresh. The embedded browser kept 1764% through refresh, opening STORE-1 and closing it back to the component Tasks tab.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Backlog keeps its themed panel visible while Safari loads the Groma iframe. The map keeps its size and appears on load. Verified both themes, refresh zoom, task navigation and the focused regression test.
<!-- SECTION:FINAL_SUMMARY:END -->
