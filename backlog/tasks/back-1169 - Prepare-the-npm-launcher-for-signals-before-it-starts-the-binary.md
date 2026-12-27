---
id: BACK-1169
title: Prepare the npm launcher for signals before it starts the binary
status: Done
assignee:
  - '@claude'
created_date: '2026-12-27T14:42:19Z'
updated_date: '2026-12-27T14:47:32Z'
field_updated_at:
  status: '2026-12-27T14:47:32.520Z'
  content: '2026-12-27T14:47:32.520Z'
labels: []
dependencies: []
references:
  - scripts/cli.cjs
  - src/test/cli-launcher.test.ts
modified_files:
  - scripts/cli.cjs
  - src/test/cli-launcher.test.ts
priority: medium
type: bug
ordinal: 704000
workflow_history:
  - at: '2026-12-27T14:42:22Z'
    status: In Progress
  - at: '2026-12-27T14:47:32Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The npm launcher `scripts/cli.cjs` starts the binary first and registers its signal handlers afterwards. A Ctrl+C or a termination signal in this short gap stops the launcher at once, while the binary keeps running. The person gets the shell prompt back too early with a wrong exit code. The launcher test for Ctrl+C failed once for this reason on macOS, in the CI of https://github.com/MrLesk/Backlog.md/pull/1452.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 A signal that arrives right after the binary starts no longer stops the launcher before the binary ends
- [x] #2 Signal handling stays the same otherwise: the launcher waits out SIGINT without sending it twice, forwards SIGTERM, SIGHUP and SIGQUIT, and registers no handlers on Windows
- [x] #3 Start errors still print the install help and exit with 1
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 bun run check:types passes when TypeScript touched
- [ ] #2 bun run check . passes when formatting/linting touched
- [ ] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Prove the gap on the old launcher with a test that sends the signal at the moment the binary starts.
2. Register the handlers before spawn in scripts/cli.cjs. Node runs signal handlers only after main() returns, so child is always set when they run.
3. Run the launcher tests, also with a temporary pause after spawn, then Biome and the type check.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
- The new test sends SIGTERM at the moment the binary starts, without a timer. On the old launcher it fails 3 of 3 times: the launcher dies from the signal and the binary keeps running.
- With a temporary pause of 600 ms after spawn, the old launcher fails 7 of the 14 signal tests in 3 of 3 runs. The new launcher passes all 14 in 3 of 3 runs. The pause is not in the change.
- The launcher test file passes on Node 20.19.6, 24.13.0 and 26.15.1 on macOS. Biome and the type check pass.
- A signal handler needs no check for a missing child: Node runs it only after main() returns, and a failed start ends the process before that.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
The npm launcher registers its signal handlers before it starts the binary. A Ctrl+C or termination signal in the first moment no longer stops the launcher while the binary keeps running.
<!-- SECTION:FINAL_SUMMARY:END -->
