---
id: BACK-1110
title: Let the saved architecture terminal test pass in color terminals
status: Done
assignee:
  - '@claude'
created_date: '2026-12-23T19:37:09Z'
updated_date: '2026-12-23T19:37:53Z'
field_updated_at:
  status: '2026-12-23T19:37:53.400Z'
  assignee: '2026-12-23T19:37:53.400Z'
  content: '2026-12-23T19:37:53.400Z'
labels: []
dependencies: []
references:
  - https://github.com/MrLesk/Backlog.md/issues/1368
modified_files:
  - src/test/tui-app-shell.test.ts
priority: low
type: bug
ordinal: 683000
workflow_history:
  - at: '2026-12-23T19:37:12Z'
    status: In Progress
  - at: '2026-12-23T19:37:53Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
One test in src/test/tui-app-shell.test.ts fails on main when the terminal supports 256 colors or truecolor, so contributors see a failure that is not theirs. In a color terminal the task list stays visible behind the Architecture popup, so other text comes before the popup border. The test expected only spaces there. CI runs without color and does not catch it.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The saved architecture test in tui-app-shell.test.ts passes with TERM=xterm-256color, with truecolor and with NO_COLOR=1.
- [x] #2 The test still fails when a flow's Steps heading lands beside the flow title instead of under it.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Match the popup border and the Steps heading without assuming what stands to the left of the popup, as issue 1368 suggests. Check both terminal modes, and break the heading once to prove the check still catches it.
<!-- SECTION:PLAN:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
The test now looks for the popup border followed by the Steps heading, wherever that border stands on the line, as issue 1368 suggests. It passes with 256 colors, truecolor and no color. With the heading moved beside the flow title on purpose, it fails in color and without color. Only the test changed.
<!-- SECTION:FINAL_SUMMARY:END -->
