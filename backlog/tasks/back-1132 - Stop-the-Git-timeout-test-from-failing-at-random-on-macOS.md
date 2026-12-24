---
id: BACK-1132
title: Stop the Git timeout test from failing at random on macOS
status: Done
assignee:
  - '@claude'
created_date: '2026-12-24T20:48:07Z'
updated_date: '2026-12-24T20:52:58Z'
field_updated_at:
  status: '2026-12-24T20:52:46.574Z'
  assignee: '2026-12-24T20:48:30.757Z'
  content: '2026-12-24T20:52:58.256Z'
labels: []
dependencies: []
references:
  - src/test/git.test.ts
modified_files:
  - src/test/git.test.ts
priority: low
type: bug
ordinal: 691000
workflow_history:
  - at: '2026-12-24T20:48:09Z'
    status: To Do
  - at: '2026-12-24T20:48:30Z'
    from: To Do
    status: In Progress
  - at: '2026-12-24T20:52:46Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The test "hard-kills a timed-out Git process group even when a child holds its pipes" in src/test/git.test.ts fails at random on a Mac. On 24 December 2026 it failed in 30 of 180 runs of unchanged code, always because the file child.pid was missing. So a full local test run can end red for this reason alone, and each time somebody has to find out again that their own change did not cause it.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The test passes in 180 runs in a row on macOS, in the same parallel loops that failed before the change
- [x] #2 The test still fails when a timeout stops only the Git process and leaves its child running
- [x] #3 The task records why the test failed only on macOS
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Measure how often the unchanged test fails, and why only on macOS.
2. Start the script of the test with sh, so that macOS does not scan it before its first start. The file no longer needs to be executable.
3. Run the same loops again on the old and the new test, side by side.
4. Check in a scratch copy that the test still fails when a timeout stops only the Git process.
5. Run types, Biome and the tests.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
**Cause.** The test writes a new shell script and lets Git start it. After 500 ms the command is stopped. Before that, the script must write the file `child.pid`. macOS scans every new executable file before its first start. The macOS log shows this as "GK performScan" and "GK scan complete" from syspolicyd. Five new scripts needed 403 to 741 ms to start. When the scan was too slow, the script was stopped before it could write the file, and the test failed with ENOENT. Linux has no such scan, and on Windows the test does not run.

**Fix.** Git now runs the script with `sh`. The file is only read then, so macOS does not scan it: five new scripts needed 4 to 6 ms. The file no longer needs to be executable. The limit of 500 ms is unchanged, and so is the product code.

**Proof on macOS.** 4 loops of 45 runs at the same time:

| 180 runs each | Failed |
| --- | --- |
| Old test, first measurement | 30 |
| Old test, side by side with the new one | 18 |
| New test, side by side with the old one | 0 |

**The test still finds the bug it was written for.** In a scratch copy where a timeout stops only the Git process, the new test failed 3 of 3 times with "Process ... survived the Git timeout", exactly like the old one.

**Other tests.** No other test starts a new script file under such a short limit. The editor tests in `src/test/server-project-files.test.ts` also start new scripts, but they wait 1 second. They passed 36 of 36 runs in 4 loops at the same time, so they are unchanged.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
The test "hard-kills a timed-out Git process group even when a child holds its pipes" now lets Git run its script with `sh` instead of starting the new file directly. macOS scans a new executable file before its first start, and that sometimes took longer than the 500 ms the test allows.

Only `src/test/git.test.ts` changed. In the same loops, side by side, the old test failed in 18 of 180 runs and the new one in none. The new test still fails when a timeout leaves the child of the Git process running. Types and Biome pass, and so do all 2,158 tests in `src` on the Mac where this test failed before.
<!-- SECTION:FINAL_SUMMARY:END -->
