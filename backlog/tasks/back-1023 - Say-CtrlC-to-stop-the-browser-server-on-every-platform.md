---
id: BACK-1023
title: Say Ctrl+C to stop the browser server on every platform
status: Done
assignee:
  - '@claude'
created_date: '2026-12-15T21:52:39Z'
updated_date: '2026-12-16T00:09:36Z'
field_updated_at:
  status: '2026-12-16T00:09:36.275Z'
  assignee: '2026-12-16T00:01:41.418Z'
  content: '2026-12-16T00:09:36.275Z'
labels: []
dependencies: []
references:
  - src/server/index.ts
  - src/cli.ts
modified_files:
  - src/server/index.ts
  - src/cli.ts
type: bug
ordinal: 602000
workflow_history:
  - at: '2026-12-15T21:52:40Z'
    status: To Do
  - at: '2026-12-16T00:01:41Z'
    from: To Do
    status: In Progress
  - at: '2026-12-16T00:09:36Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
On macOS, `backlog browser` prints "Press Cmd+C to stop the server", and `backlog browser --help` says "Ctrl+C or Cmd+C to stop" on every platform. In a macOS terminal Cmd+C copies the selection and Ctrl+C stops the process, as everywhere else. Someone who follows the message cannot stop the server and has to work out why.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The start message of `backlog browser` names Ctrl+C on macOS, Linux and Windows.
- [x] #2 `backlog browser --help` names only Ctrl+C.
- [x] #3 No other text shipped in the binary tells people to press Cmd+C to stop a process.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Verify on this Mac how the running server stops: Ctrl+C in a pseudo-terminal sends SIGINT and the browser command shuts down; Cmd+C is the terminal app's copy shortcut and sends nothing to the process. Linux and Windows terminals deliver Ctrl+C as SIGINT too (the same handler in src/cli.ts).
2. src/server/index.ts: drop the darwin branch and print one fixed "Press Ctrl+C to stop the server" line.
3. src/cli.ts: the browser command description says "Ctrl+C to stop" only. Touch only that line (BACK-1051 and BACK-1025 also edit src/cli.ts).
4. git grep for Cmd+C in shipped text to prove AC #3.
5. Check by reading backlog browser --help and one start of backlog browser in a scratch project on a free port. No test: two fixed strings without logic (CLAUDE.md: do not freeze wording).
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Checked on macOS before the change: started `backlog browser` in a pseudo-terminal in a scratch project on a free port; it printed "Press Cmd+C to stop the server", and Ctrl+C (byte 0x03, which the terminal turns into SIGINT) stopped it through the SIGINT handler in the browser command ("Received SIGINT. Shutting down server... Server stopped", exit 0). Cmd+C is the terminal app's Copy shortcut and sends nothing to the process. Linux and Windows terminals also deliver Ctrl+C as SIGINT, so one key works everywhere and the platform branch is gone.
No new test: two fixed strings without logic, and no existing test asserts them.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
The browser server start message and `backlog browser --help` now name only Ctrl+C. The start message on macOS said Cmd+C, which copies in a macOS terminal and does not stop the process; the help said "Ctrl+C or Cmd+C" on every platform.

Changes: src/server/index.ts prints one fixed "Press Ctrl+C to stop the server" line (platform branch removed); src/cli.ts browser description ends with "Ctrl+C to stop" (Biome folded it onto one line).

Verification: same pseudo-terminal start in a scratch project after the change printed "Press Ctrl+C to stop the server" and Ctrl+C stopped it with exit 0; `backlog browser --help` reads "(default host 127.0.0.1, Ctrl+C to stop)"; git grep finds no Cmd+C stop hint left outside task files. bun run check:types and bun run check . pass; bun run test: 1914 pass, 3 fail, all three in scripts/update-nix.test.cjs (known local Node v24 environment failures).

Not verified by running: Linux and Windows terminals (same SIGINT handler, no platform-specific code left).
<!-- SECTION:FINAL_SUMMARY:END -->
