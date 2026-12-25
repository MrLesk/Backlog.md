---
id: BACK-943
title: Match task order in embedded Groma to the Backlog CLI
status: Done
assignee:
  - '@codex'
created_date: '2026-12-12T14:52:59Z'
updated_date: '2026-12-12T15:01:45Z'
labels: []
dependencies: []
references:
  - src/server/groma-plugin.ts
modified_files:
  - src/server/groma-plugin.ts
type: bug
ordinal: 523000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
After a board move changes the manual order, the component Tasks tab in Backlog shows different rows first from the same component in standalone Groma.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Embedded work snapshots follow the same default manual, priority and ID order as the local task list for each project.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Use the default CLI sort with the project priority list before emitting the Groma snapshot. Compare both maps with a manual move that contradicts ID order, then run server checks.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
In a private copy of Orbit Cloud, moving STORE-4 ahead of STORE-1 left the old embedded snapshot in ID order. With the new build, both maps agreed on all 25 tasks and 22 pins after creating one more task. Both component panels listed STORE-4, STORE-1 and STORE-6 in that order. Type, Biome and build checks passed, as did 34 server and CLI tests. Code hygiene reported no issues on changed lines.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
The embedded map now uses the CLI task order within each project. Verified a manual move on both maps and checked the server and CLI flows.
<!-- SECTION:FINAL_SUMMARY:END -->
