---
id: BACK-1138
title: Stop the initial scan test from failing at random on macOS
status: Done
assignee:
  - '@claude'
created_date: '2026-12-24T22:35:30Z'
updated_date: '2026-12-24T22:40:02Z'
field_updated_at:
  status: '2026-12-24T22:40:02.193Z'
  content: '2026-12-24T22:40:02.193Z'
labels: []
dependencies: []
references:
  - src/test/content-store.test.ts
priority: low
type: bug
ordinal: 694000
workflow_history:
  - at: '2026-12-24T22:35:32Z'
    status: In Progress
  - at: '2026-12-24T22:40:02Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The test "includes a new untracked task saved by another process during the initial scan" in src/test/content-store.test.ts fails at random on a Mac. On 24 December 2026 it failed in 9 of 80 runs, always with an empty task list instead of TASK-1. So a full local test run can end red for this reason alone. CI runs this file only on Linux, where the failure does not show.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The test passes in 150 runs in a row on macOS, in the same parallel loops in which the old test fails
- [x] #2 The test fails when the store loses a file event that arrives during the initial scan
- [x] #3 The task records whether a real live session also misses a file that is saved during the initial scan
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Record the raw file events in the old test to see if macOS reports the saved file.
2. Open real live sessions while a second process saves files, to see if the app is affected too.
3. Send the file event from the test itself, like the other tests in this file.
4. Break the code on purpose in scratch copies to see if the test notices it.
5. Run the old and the new test side by side in the same loops.
6. Run types, Biome, codehygiene and the tests.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
**Cause.** The store starts its file watchers, reads all files and then handles the events that came in while it was reading. The old test saved a new file 1.6 ms after the last watcher had started and expected a real event for it. macOS sometimes reports nothing for a change at that moment (BACK-1123 describes this gap). 125 runs each, with every raw file event written down:

| New file saved | Runs without any file event | Runs with an empty first list |
| --- | --- | --- |
| Right after the start, like the old test | 9 of 125 | the same 9 |
| 150 ms later | 0 of 125 | 0 |

**The app is not affected.** When the event was lost, the task still appeared after about one second, because the store compares the times of its folders every second. I also opened 20 real live sessions in Git projects with 300 tasks while a second process saved 1,800 files, half of them new and half of them edits of tasks, documents and decisions. 192 of them were missing in the first view. All of them were shown within 1.2 seconds, by the regular check or by the second read from BACK-1123.

**Fix.** The test now sends the file event itself with `captureWatchCallbacks`, like other tests in this file, so no event can get lost. The pause of 150 ms is no longer needed. The product code is unchanged.

**The test is worth keeping.** `loadInitialData` has a cognitive score of 33. In two scratch copies, the store dropped the events that arrived during the first read, or kept them and never used them. The new test failed in both, and no other test in this file did.

**Proof on macOS.** 5 loops of 30 runs, old and new test at the same time:

| 150 runs each | Failed |
| --- | --- |
| Old test | 8 |
| New test | 0 |

**Are there more tests like this?** I ran the tests in a scratch copy in which the watchers of the store never report anything. All 73 tests in this file pass there, so none of them needs a real file event any more. In the 29 other test files that use the live store, only one test needs one: "publishes the resolved ID after retitling a separate CLI with a warm branch cache". It starts a separate program before it changes the file, so the gap is long over. It passed 60 of 60 runs with real watchers and is unchanged.

Modified files: src/test/content-store.test.ts
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
The test "includes a new untracked task saved by another process during the initial scan" saved a file right after the file watchers had started. macOS sometimes loses the event for such a file, so the first list was empty. The test now sends the event itself.

Only `src/test/content-store.test.ts` changed. In the same loops, side by side, the old test failed in 8 of 150 runs and the new one in none. The new test still fails when the store loses an event that arrives during the first read. A real live session also misses some of these files in its first view, but it showed all of them within 1.2 seconds. Types and Biome pass, and so do all 2,176 tests in `src` on the Mac where the old test failed.
<!-- SECTION:FINAL_SUMMARY:END -->
