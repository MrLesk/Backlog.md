---
id: BACK-1078
title: Release destroyed terminal rows after live list updates
status: Done
assignee:
  - '@codex'
created_date: '2026-12-16T20:36:37Z'
updated_date: '2026-12-16T20:40:07Z'
field_updated_at:
  content: '2026-12-16T20:40:07.773Z'
  status: '2026-12-16T20:40:07.773Z'
labels: []
dependencies: []
references:
  - src/ui/task-viewer-with-search.ts
  - https://github.com/MrLesk/Backlog.md/issues/1318
  - https://github.com/MrLesk/Backlog.md/pull/1319
modified_files:
  - src/test/tui-app-shell.test.ts
  - patches/neo-neo-bblessed@2.0.1.patch
  - package.json
  - bun.lock
priority: high
type: bug
ordinal: 657000
workflow_history:
  - at: '2026-12-16T20:36:37Z'
    status: In Progress
  - at: '2026-12-16T20:40:07Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
A task list rebuild leaves each discarded row in the screen’s input registries. With four tasks, 20 live changes kept 80 destroyed rows in memory. The installed widget library only unregisters the root when destroying a subtree.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Live task updates leave no destroyed rows registered for mouse or keyboard events.
- [x] #2 Destroying a group releases its descendants while surviving widgets still respond to mouse and keyboard input.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Use a real terminal shell fixture and an external task edit to expose retained input targets after refresh. Existing tests verify focus and clicks but do not observe retained rows. Patch the installed 2.0.1 dependency at widget destruction, verify both module formats, rerun repeated edits, and check a surviving interactive list, the build and terminal tests.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
The regression failed before patching. Four tasks and 160 live edits retained 640 destroyed rows before and zero after. Mouse targets stayed at 25. Removing 50 groups left 150 destroyed mouse targets and 50 keyboard targets before, zero after in both module formats. The sibling list remained usable by mouse and keyboard. Frozen installs including the isolated linker, the bun2nix lock comparison, the build, types, Biome, 127 focused tests, 12 interactive tests and readability review passed.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Patch the installed widget library to remove destroyed descendants from the screen’s input lists. Live replacements release their old rows without disturbing surviving controls.
<!-- SECTION:FINAL_SUMMARY:END -->
