---
id: BACK-871
title: Release destroyed terminal widgets from screen input registries
status: Done
assignee:
  - '@huaixv'
created_date: '2026-12-02T15:37:48Z'
updated_date: '2026-12-02T15:49:33Z'
labels: []
dependencies: []
modified_files:
  - src/test/tui-task-viewer-focus.test.ts
  - src/test/tui-widget-lifecycle.test.ts
  - patches/neo-neo-bblessed@1.0.11.patch
  - package.json
  - bun.lock
type: bug
ordinal: 464000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Long-running terminal task views retain destroyed list rows through the screen mouse registry. Repeated live updates keep old lists, callbacks and task data reachable even after garbage collection.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Repeated task-list refreshes keep registered mouse and keyboard widgets bounded to the current view.
- [x] #2 Destroying nested widgets removes their descendants from screen input registries while live sibling widgets remain usable.
- [x] #3 List keyboard navigation and mouse selection still work after refresh and teardown.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Reproduce repeated task-list retention on current upstream with a supported viewer flow. 2. Patch blessed subtree destruction to unregister all destroyed descendants once per input registry. 3. Verify repeated refresh, nested teardown, keyboard/mouse behavior, types, formatting and packaging. 4. Report the confirmed leak and submit a draft PR; port the same fix to the custom local branch.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Confirmed on main 0dd898ff (1.57.4), neo-neo-bblessed 1.0.11. Before patch: refresh flow retained 80 replaced rows (12 -> 92 mouse entries), nested teardown retained 3 widgets (expected 3, got 6). After patch: both regression flows pass and sibling mouse/keyboard input works. Related TUI suite: 173 pass, 11 skip, 0 fail; supplemental PTY tests: 11 pass. Types (577 files), Biome (484 files), frozen isolated install with regression rerun, bundled and compiled builds pass. Node CI trust/Nix tests: 7 pass; regenerated bun.nix is unchanged. Code Hygiene: no findings on changed lines or patched destroy function. Issue: https://github.com/MrLesk/Backlog.md/issues/1318. Custom branch backport is tracked separately from this upstream fix.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Destroying a terminal widget now removes its entire subtree from mouse and keyboard registries before the existing free/destroy callbacks. This prevents live task-list updates from retaining old rows and task data. Both module exports are patched without changing the dependency version, with flow regressions for repeated refresh and nested teardown preserving live sibling input.
<!-- SECTION:FINAL_SUMMARY:END -->
