---
id: BACK-991
title: Open the selected decision or draft from the terminal workspace Overview
status: Done
assignee:
  - '@codex'
created_date: '2026-12-14T01:56:06Z'
updated_date: '2026-12-14T01:58:56Z'
field_updated_at:
  status: '2026-12-14T01:58:56.937Z'
  content: '2026-12-14T01:58:56.937Z'
labels: []
dependencies: []
references:
  - terminal-widgets
  - src/ui/views/overview-view.ts
  - src/ui/superproject-overview-model.ts
  - src/ui/app-shell.ts
  - src/ui/views/view-types.ts
modified_files:
  - src/test/tui-app-shell.test.ts
  - src/ui/superproject-overview-model.ts
  - src/ui/views/view-types.ts
  - src/ui/app-shell.ts
  - src/ui/views/overview-view.ts
type: bug
ordinal: 570000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The workspace Overview advertises Open for proposed decisions and drafts. Enter on Orbit Cloud’s decision-1 or Storefront Web’s DRAFT-1 leaves the user on Overview. A record ID alone cannot distinguish the same ID in a sibling project.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Open a proposed decision or draft from the workspace waiting list using Enter or the Open button. Resolve the owner and record together for the root and nested projects.
- [x] #2 Keep the selection tied to that project and ID while the list refreshes. Step through repeated IDs and a record that is not first in its own list.
- [x] #3 Preserve project, task and question navigation. Exercise the built terminal, regression tests, interactive checks, types and style.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Reproduce Open on a proposed decision at the root and a draft in a nested project, including IDs used in multiple projects.
2. Keep the owner key and record ID in Overview. Route the selection to the existing decision and draft readers without opening an unrelated task session.
3. Exercise Enter, the mouse action, a live refresh and the existing project and question flows. Check types, style, the compiled terminal and the interactive suite.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Before the fix, Enter and the clickable Open action did nothing for decisions and drafts. Live rename moved the selection to another record. The two shell regressions failed on those paths and now pass. In a built binary against Orbit, opened the root decision and Storefront decision-2 with Enter, clicked Open for Storefront DRAFT-1, and switched to Checkout DRAFT-1. Confirmed the selected project, title and contents, then verified the STORE-3 question still opens its task. 46 focused and 11 interactive tests, the binary build, Bun types, tsc, Biome and Code Hygiene all passed.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Workspace Overview carries each draft and proposed decision’s project and ID into the existing reader. That identity also keeps a selection on the same record during a live rename. Opening a record no longer goes through a task list load.
<!-- SECTION:FINAL_SUMMARY:END -->
