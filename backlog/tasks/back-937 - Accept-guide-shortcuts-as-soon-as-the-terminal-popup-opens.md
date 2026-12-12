---
id: BACK-937
title: Accept guide shortcuts as soon as the terminal popup opens
status: Done
assignee:
  - '@codex'
created_date: '2026-12-12T01:16:11Z'
updated_date: '2026-12-12T01:17:39Z'
labels: []
dependencies: []
references:
  - src/ui/components/splash-popup.ts
  - src/test/tui-app-shell.test.ts
modified_files:
  - src/test/tui-app-shell.test.ts
  - src/ui/components/splash-popup.ts
type: bug
ordinal: 517000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The Linux UI test caught Quick Start staying on screen after pressing 4 in a newly opened guide. The popup renders one event-loop turn before its reader receives focus. A fast first key can go to the underlying view.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Clicking Intro & Guides and pressing 4 on the first visible frame opens Agent Guides.
- [x] #2 The 0 shortcut, mouse close control and focus return keep working from Overview and Kanban.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Reproduce the first-frame interaction in the existing terminal shell flow. The failed Linux job 150426566386 showed the quick start pane still visible after pressing 4.
2. Give the reader focus before rendering the popup and keep the normal close flow.
3. Check keyboard and mouse controls, types, Biome, the compiled terminal and the interactive suite.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
The existing shell flow now presses 4 after the first frame offering Agent Guides. It reproduced the same Linux failure locally before the change and passed afterwards. The compiled CLI also handled 0, 4, 0 and returned to Kanban. Types, Biome, build, 14 focused tests and all 11 interactive tests passed. Reviewed keyboard dispatch, mouse close, focus return and Code Hygiene results.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
The guide reader takes focus before its first render. This prevents a lost first key without changing the shortcut, adding a delay or relaxing the test.
<!-- SECTION:FINAL_SUMMARY:END -->
