---
id: BACK-931
title: Keep Overview navigation responsive while project data loads
status: Done
assignee:
  - '@codex'
created_date: '2026-12-12T00:37:09Z'
updated_date: '2026-12-12T00:39:08Z'
labels: []
dependencies: []
references:
  - src/ui/views/overview-view.ts
  - src/test/tui-workspace-records-pty.test.ts
modified_files:
  - src/test/tui-app-shell.test.ts
  - src/ui/views/overview-view.ts
  - src/test/tui-workspace-records-pty.test.ts
type: bug
ordinal: 511000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
A quick switch from Overview to Statistics can let a slow task read update a removed view. Nested workspace Enter and Tab also need to work as soon as the controls appear. Both flows failed on GitHub Actions.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Leaving Overview while records load does not redraw the old tab or move focus away from Statistics.
- [x] #2 A single Enter drills down one level, Backspace returns one level and Tab opens the selected project board in the terminal.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Hold the project read open in the existing Statistics navigation test and switch tabs before it completes. Check the nested terminal sequence against the actual screens.
2. Guard late UI work, show nested commands when ready and use one selection callback per Enter. Check headless and interactive terminal flows, types, Biome and build.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
The gated Statistics test reproduced the parent.width exception before the fix. Seven shell and workspace checks and eleven interactive terminal checks now pass. The board test waits for the actual board instead of an ID already visible in Overview. Verified one Enter and one Backspace return from Commerce to Orbit in the compiled CLI. Type checking, Biome, build and Code Hygiene passed.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Ignored reads that finished after the view was removed. Enabled workspace commands with the loaded rows and let the list handle Enter once. Verified delayed loading and nested keyboard navigation.
<!-- SECTION:FINAL_SUMMARY:END -->
