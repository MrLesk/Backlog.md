---
id: BACK-1165
title: Let backlog browser use any free port with --port 0
status: Done
assignee:
  - '@claude'
created_date: '2026-12-27T13:02:10Z'
updated_date: '2026-12-27T13:07:15Z'
field_updated_at:
  content: '2026-12-27T13:07:15.452Z'
  status: '2026-12-27T13:07:15.452Z'
labels: []
dependencies: []
references:
  - src/cli.ts
  - src/server/index.ts
  - src/test/cli-browser-port.test.ts
modified_files:
  - src/cli.ts
  - src/server/index.ts
  - src/test/cli-browser-port.test.ts
  - CLI-INSTRUCTIONS.md
type: enhancement
ordinal: 703000
workflow_history:
  - at: '2026-12-27T13:02:13Z'
    status: In Progress
  - at: '2026-12-27T13:03:56Z'
    checked: {ac: [1, 2, 3]}
  - at: '2026-12-27T13:07:15Z'
    from: In Progress
    status: Done
    checked: {dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
An app or script that starts the browser UI has to guess a free port, because --port 0 is refused by a range check that dates from the first web server. groma web --port 0 already picks a free port, and both tools should work the same way (decided by Alex on 2026-12-27).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 backlog browser --port 0 serves on a free port and prints the address with that port
- [x] #2 With automatic opening on, the browser opens the same address
- [x] #3 A saved default port of 0 is still refused, and other invalid ports are refused as before
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Accept 0 for --port only and skip the busy-port check for it, because the system never picks a busy port. Build the printed and opened address from the port the server got. Test: start with --port 0, read the printed address and load the tasks through it; it catches a printed port 0 and a jump to port 1, which no current test covers. The test that used --port 0 as an invalid port uses 65536.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Real starts: --port 0 served on a free port, printed it, and a stand-in browser received the same address. With --host 0.0.0.0 the warning, which appears before the server listens, says that the port is chosen at startup. A saved default_port of 0 and --port=-1 stop with the error, which now names --port 0. The new test fails when the printed address uses the requested port and when 0 is treated as busy.

Types, Biome and the full suite pass: 2291 tests, 13 skipped, 0 failed.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
backlog browser --port 0 serves on a free port, then prints and opens the address with that port. A saved default port of 0 is still refused.
<!-- SECTION:FINAL_SUMMARY:END -->
