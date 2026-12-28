---
id: BACK-1173
title: Isolate terminal colors in the TUI shell tests
status: Done
assignee:
  - '@codex'
created_date: '2026-12-28T19:52:40Z'
updated_date: '2026-12-28T19:55:30Z'
field_updated_at:
  content: '2026-12-28T19:55:30.258Z'
  status: '2026-12-28T19:55:30.258Z'
labels: []
dependencies: []
references:
  - https://github.com/MrLesk/Backlog.md/issues/1460
  - src/test/tui-app-shell.test.ts
modified_files:
  - src/test/tui-app-shell.test.ts
type: bug
ordinal: 708000
workflow_history:
  - at: '2026-12-28T19:52:43Z'
    status: In Progress
  - at: '2026-12-28T19:55:30Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The terminal test for the open question marker expects color even when the caller sets NO_COLOR or TERM=dumb. The application correctly honors those settings, which makes the test fail on some machines.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The existing test verifies the colored marker and the waiting filter with NO_COLOR set, TERM=dumb, and a color terminal.
- [x] #2 The test leaves the original terminal settings intact and does not change application behavior.
- [x] #3 The two workspace tests that inspect content behind a popup also pass with colors disabled by the caller.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Give the three existing tests that require colors one shared setup for NO_COLOR, TERM and the requested theme. Restore the original values after each test.
2. Verify each failure and the fix with color enabled and disabled. Run the full TUI shell file, type checks and lint.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Before the change, NO_COLOR=1 and TERM=dumb both failed at the marker color check. With TERM=xterm-256color and NO_COLOR unset, all nine assertions passed.

The full file exposed the same failure in two workspace tests. On unchanged main, all three fail with either NO_COLOR=1 or TERM=dumb, and all three pass with color enabled.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
All three tests passed with NO_COLOR=1, TERM=dumb, both set, both unset and a normal color terminal. A temporary check around each run confirmed that NO_COLOR, TERM and the configured mode were restored. All 64 shell tests passed with NO_COLOR=1 and TERM=dumb together. Type checking and lint passed. No application code or assertions changed.
<!-- SECTION:FINAL_SUMMARY:END -->
