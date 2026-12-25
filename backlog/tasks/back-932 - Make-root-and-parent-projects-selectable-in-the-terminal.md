---
id: BACK-932
title: Make root and parent projects selectable in the terminal
status: Done
assignee:
  - '@codex'
created_date: '2026-12-12T00:46:24Z'
updated_date: '2026-12-12T00:51:21Z'
labels: []
dependencies: []
references:
  - src/ui/superproject-session.ts
  - src/ui/views/overview-view.ts
modified_files:
  - src/test/tui-workspace-records-pty.test.ts
  - src/ui/superproject-session.ts
  - src/ui/board.ts
  - src/ui/task-viewer-with-search.ts
  - src/ui/views/overview-view.ts
  - src/ui/superproject-overview-model.ts
type: bug
ordinal: 512000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The terminal switcher skips the root and every parent project, even when they own tasks. Orbit Cloud counts 13 open tasks but three belong to projects the switcher cannot open. The Projects view also describes seven mounted projects as five repos.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The switcher distinguishes Projects Home, the root and record-owning parent projects from each leaf. Each entry shows its own open count and opens its own tasks.
- [x] #2 The terminal Projects heading counts mounted projects and shows the aggregate open count. Nested navigation and the existing plain overview totals remain correct.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Verify the mismatch using a root, parent and leaf with their own tasks. Exercise project selection in the terminal tests, including the return to Projects Home.
2. Keep the existing project keys and leaf selection. Use each selectable project's local task summary, distinguish the root board from Projects Home and align the interactive labels. Check nested navigation, types, Biome and build.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Before the fix a leaf board could only switch to Projects Home or another leaf. The new terminal test now opens Pricing in its parent and Roadmap at the root. Verified the compiled Orbit switcher shows one open task each for Orbit Cloud, Commerce and Platform, four for Storefront, and a separate Projects Home action returning to seven mounted projects. Overview and Statistics both count 13 open of 18, including root work. Type checks, Biome, build, 17 focused tests and 11 interactive tests passed. Reviewed the changed code and Code Hygiene results.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Used the local summary for each selectable project, including the root and parents with records. Kept subtree totals in Overview and made the terminal project labels consistent.
<!-- SECTION:FINAL_SUMMARY:END -->
