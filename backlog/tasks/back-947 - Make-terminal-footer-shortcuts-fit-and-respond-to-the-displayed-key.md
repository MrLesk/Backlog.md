---
id: BACK-947
title: Make terminal footer shortcuts fit and respond to the displayed key
status: Done
assignee:
  - '@codex'
created_date: '2026-12-12T18:20:31Z'
updated_date: '2026-12-12T18:26:22Z'
labels: []
dependencies: []
references:
  - src/ui/footer-content.ts
  - src/ui/components/action-bar.ts
  - src/ui/tui.ts
  - src/ui/views/milestones-view.ts
modified_files:
  - src/test/tui-app-shell.test.ts
  - src/ui/footer-content.ts
  - src/ui/tui.ts
  - src/ui/components/action-bar.ts
  - src/ui/views/milestones-view.ts
type: bug
ordinal: 527000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
At 80 columns, Kanban clips Quit. With a filter applied it also drops Help. Clicking F in the filter shortcuts opens Milestone instead of Labels because click areas include equal shares of the whole label.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 At 64 and 80 columns the Tasks and Kanban footers keep shortcuts visible on complete rows, including Help and Quit.
- [x] #2 Clicking a displayed key in a grouped shortcut triggers that key, with the same result as pressing it. Separate task actions have clear click targets.
- [x] #3 The same layout and click rules apply after a resize and to shared footer controls.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Add a shell flow for a grouped filter click and a narrow, resized footer. Current tests click single actions at wide sizes only.
2. Wrap at shortcut boundaries and use the rendered row count for layout. Map clicks to the actual shortcut text and give Edit, Move and Archive distinct targets.
3. Compare keyboard and mouse controls on both tabs, run terminal checks, and confirm the nested project and selected task are preserved.

Clicking the right arrow in the Kanban footer leaves the selection at STORE-1 while the key selects STORE-3. Include arrow clicks in the same fix and deliver clicks through the terminal program keyboard event.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Milestones shared the grouped shortcut problem for Board and Tasks. Split the two actions there as well.

Observed Kanban F opening Milestone in the regression test before the fix. Clicked F, the right arrow, Move, Help and Quit in a terminal. Verified complete Kanban and Tasks controls at 80 and 64 columns, with the same project after resize. Verified the Milestones shortcuts in the compiled CLI. All 101 focused and 11 interactive tests passed, along with types, Biome, build and Code Hygiene on all five files.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Wrap whole shortcuts across as many rows as needed. Clicks now follow the displayed key through the terminal keyboard handler. Split Edit, Move and Archive on Kanban and Board and Tasks on Milestones.
<!-- SECTION:FINAL_SUMMARY:END -->
