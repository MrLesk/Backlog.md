---
id: BACK-1084
title: Stabilize browser shutdown and Windows Git tests in CI
status: Done
assignee:
  - '@codex'
created_date: '2026-12-17T23:51:29Z'
updated_date: '2026-12-17T23:56:37Z'
field_updated_at:
  content: '2026-12-17T23:56:37.138Z'
  status: '2026-12-17T23:56:37.138Z'
labels: []
dependencies: []
references:
  - src/test/cli-launcher.test.ts
  - .github/workflows/ci.yml
  - https://github.com/MrLesk/Backlog.md/actions/runs/50180039500
modified_files:
  - src/test/cli-launcher.test.ts
  - .github/workflows/ci.yml
type: bug
ordinal: 663000
workflow_history:
  - at: '2026-12-17T23:51:31Z'
    status: In Progress
  - at: '2026-12-17T23:56:37Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Backlog 2.0 CI read browser output before the pipe drained on macOS. Four Git-based tests timed out on one Windows runner while their code was unchanged.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The pending-opener test verifies both browser exit and completed cleanup even if the last output arrives after the process exits.
- [x] #2 Windows CI reduces competition between Git-heavy test files without dropping tests or changing timeouts, assertions, or Linux and macOS concurrency.
- [x] #3 Focused and platform checks preserve browser shutdown, Git, worktree and proxy coverage.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Check the CI logs and earlier results. Reproduce the macOS output ordering with a busy test process using the pinned Bun.
2. Await stream closure before checking the last message. Reduce Windows worker overlap, keeping the platform test selection intact.
3. Verify the delayed-reader case, platform profile, type check and lint. Follow the main and 2.0 builds.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
An isolated copy on Bun 1.4.4 paused the test reader for 460 ms after cleanup started. The unmodified test saw the browser exit before it received the last line and failed. The same probe passed after awaiting the existing close promise. The pause is confined to the reproduction.
The four Windows timeouts in run 50180039500 took 10.03 to 11.44 seconds. Earlier runs passed the same Git cases. Reducing the Windows worker count limits competing subprocesses. Comparing the parsed CI workflows confirmed this is the only scheduling change.
Local checks passed on macOS with Bun 1.4.4. Type checking, Biome, the CLI bundle, 15 launcher tests and the platform profile with both four and two workers passed. Both profiles ran the same 565 cases in 34 files with 2,196 assertions. Code Hygiene reported no findings in the test. The workflow was reviewed separately.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Wait for the launcher output to close before checking the final browser cleanup message. Use two Windows workers to reduce contention between Git tests. Keep all test cases, timeouts and process-exit checks. Verify Windows timings in the main and 2.0 builds.
<!-- SECTION:FINAL_SUMMARY:END -->
