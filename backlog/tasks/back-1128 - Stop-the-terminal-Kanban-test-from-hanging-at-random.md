---
id: BACK-1128
title: Stop the terminal Kanban test from hanging at random
status: Done
assignee:
  - '@claude'
created_date: '2026-12-24T19:34:05Z'
updated_date: '2026-12-24T19:51:39Z'
field_updated_at:
  status: '2026-12-24T19:51:39.715Z'
  assignee: '2026-12-24T19:34:22.450Z'
  content: '2026-12-24T19:51:39.715Z'
labels: []
dependencies: []
references:
  - src/test/tui-app-shell.test.ts
  - https://github.com/MrLesk/Backlog.md/actions/runs/51644851669
modified_files:
  - src/test/tui-app-shell.test.ts
priority: medium
type: bug
ordinal: 690000
workflow_history:
  - at: '2026-12-24T19:34:10Z'
    status: To Do
  - at: '2026-12-24T19:34:22Z'
    from: To Do
    status: In Progress
  - at: '2026-12-24T19:51:39Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The test "opens a task with a click and with Enter and comes back to it" in src/test/tui-app-shell.test.ts turned CI on main red twice on 24 December 2026, on two commits that did not touch the terminal: 1dedc693 and c457c154. The log only says "timed out after 10000ms". It names no step and shows no screen, so nobody could see what went wrong. Any merge can fail the same way, and people learn to rerun CI instead of reading the error.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The test passes in 500 runs in a row on macOS and on Linux, in the same parallel loops that failed before the change
- [x] #2 A step of a milestone lane test that fails while a popup is open ends the test with the failed wait and the screen, not with a timeout
- [x] #3 The task records the cause and whether a person in a real terminal can lose a key in the same way
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Trace the failing runs: when the popup is drawn, when it takes the keyboard and when Escape arrives.
2. Check in a real terminal on macOS and Linux whether a person can lose a key in the same way. Fix the terminal UI if so, and only the test harness if not.
3. Let waitFor in the test harness return only after an open popup has the keyboard, and remove the waits that other tests place by hand for the same reason.
4. Let withBoard end a failed test at once, so that the failed wait and the screen are shown.
5. Compare the failure rate before and after with the same loops on macOS and Linux, then run types, Biome and the tests.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
**Cause.** A task popup is drawn first and takes the keyboard one turn of the event loop later (`setImmediate` in `createTaskPopup`, `src/ui/task-viewer-with-search.ts`). `waitFor` in the test harness checks the screen from a 15 ms timer. When that timer ran between the two steps, the test saw the popup and pressed Escape too early. The Escape went to the board, which ignores it while a popup is open. The popup stayed open and the next wait gave up after 2 seconds. The cleanup of `withBoard` then pressed Ctrl+C. The board ignores that too while a popup is open, so the test waited for the shell until the time limit, and the real error was never shown.

**A person cannot lose a key this way.** The app reads the next key from the terminal only after the popup has the keyboard. In a real terminal, an Escape sent at the moment the popup appeared closed 300 of 300 popups on macOS and 300 of 300 on Linux. So the terminal UI is unchanged. Windows was not checked.

**Why the popup does not take the keyboard at once.** This was tried and rejected. After a click, the terminal library gives the keyboard to the clicked board, so a popup opened with a click then ignores Escape. The short delay prevents that.

**Proof.** The same loops on the old and the new code, side by side: 3 loops of 180 runs each, with a limit of 4 seconds. All 70 failures were this hang.

| 540 runs each | Before | After |
| --- | --- | --- |
| macOS | 13 failed | 0 failed |
| Linux | 57 failed | 0 failed |

**Other tests.** In a copy where the machine stalls for 20 ms while a popup opens, six tests of this file failed with the old harness and none with the new one. Only one of the six is a milestone lane test, because the other lane tests never open a task popup. The other terminal test files passed in that copy without a change.

**A failed step with an open popup.** With a step that leaves the popup open, the old code said only "timed out after 10000ms". The new code names the failed wait and prints the screen after 2.2 seconds.

**Full suite.** 2,146 tests passed and one failed: "hard-kills a timed-out Git process group even when a child holds its pipes" in `src/test/git.test.ts`. It has nothing to do with this change and also failed 1 of 10 times in the unchanged code. It gives a new shell script 500 ms to start. macOS checks a new script file on its first start, and that took 70 to 811 ms on this Mac.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
`waitFor` in `src/test/tui-app-shell.test.ts` now returns one turn of the event loop after the screen shows what the test waits for. By then a new popup has the keyboard, so the next key of the test cannot get lost. This also replaces five waits that two other tests placed by hand. `withBoard` no longer waits for the shell after a failed step, so the failed wait and the screen are shown instead of a timeout.

Only this test file changed, because a person in a real terminal cannot lose a key this way. 540 runs passed on macOS and 540 on Linux. Before the change, 13 and 57 of 540 failed. Types and Biome pass. The full suite passes, except for one Git test that also fails at random on macOS without this change (see the notes).
<!-- SECTION:FINAL_SUMMARY:END -->
