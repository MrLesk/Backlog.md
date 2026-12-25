---
id: BACK-1141
title: Stop the duplicate preview refresh test from failing at random
status: Done
assignee:
  - '@claude'
created_date: '2026-12-25T08:23:38Z'
updated_date: '2026-12-25T08:27:34Z'
field_updated_at:
  status: '2026-12-25T08:27:34.568Z'
  content: '2026-12-25T08:27:34.568Z'
labels: []
dependencies: []
references:
  - src/test/server-duplicate-repair.test.ts
modified_files:
  - src/test/server-duplicate-repair.test.ts
priority: low
type: bug
ordinal: 695000
workflow_history:
  - at: '2026-12-25T08:23:48Z'
    status: In Progress
  - at: '2026-12-25T08:27:34Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The test "publishes a real preview refresh once before queued watcher reconciliation" in src/test/server-duplicate-repair.test.ts expects one update message for the browser. On a busy computer it sometimes gets two. On 25 December 2026 it failed in 4 of 75 runs on a Mac with a high load. So a full local test run, or the Linux job in CI, can end red for this reason alone.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The test gets exactly one update message in 150 runs, in the same parallel loops in which the old test fails at random
- [x] #2 The test fails when the duplicate preview does not refresh the task list, or does not tell the browser about the change
- [x] #3 The task records whether the app itself sends update messages when nothing changed
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Log every change that the store reports while the old test runs, to see where the second message comes from.
2. Check the real app without the replaced load function, to see if it is affected too.
3. Hold the file read (`listTasks`) in the test, like the test next to it, instead of replacing `loadTasks`.
4. Break the code on purpose in private copies to see if the test notices it.
5. Run the old and the new test side by side in the same loops.
6. Run types, Biome, codehygiene and the tests.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
**Cause.** The test replaced `loadTasks`. `Core.loadContentStoreCorpus` then takes a path that only tests use, and this path returned the two active tasks with the same number, `TASK-1` and `TASK-01`, in the other order. The store compares the old and the new list, so it reported the swap as a change. The real edit was the second change. The server joins changes that come within 75 ms into one message. On a busy computer the second change sometimes came later, and the browser got two messages. I wrote down every change that the store reported during the test:

| 75 runs each | Reported changes |
| --- | --- |
| Old test | 2 in every run |
| New test | 1 in every run |

**The app is not affected.** In a live session without the replaced function, a refresh or a preview after no edit reported no change. I tried it with two normal tasks, with `TASK-1` and `TASK-01`, and with `TASK-1` twice.

**Fix.** The test now holds the file read (`listTasks`), like the test next to it. The product code is unchanged.

**The test protects its rule again.** I broke the code on purpose in private copies, 5 runs each:

| Break | Old test | New test |
| --- | --- | --- |
| The preview does not refresh the task list | fails | fails |
| The preview refreshes the list, but reports no change | passes | fails |
| The server ignores the reported change | fails | fails |

The second break is the bug that this test was written for (BACK-568). In the old test, the message about the swap hid it.

**Proof on macOS.** 3 loops of 50 runs, old and new test at the same time, on a computer with a load of 110 to 157 on 10 cores:

| 150 runs each | Failed |
| --- | --- |
| Old test | 2 |
| New test | 0 |

**Are there more tests like this?** Two other tests replace `loadTasks`, in `task-watcher.test.ts` and `content-store.test.ts`. Each of them uses only one task, so nothing can swap places there.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
The test "publishes a real preview refresh once before queued watcher reconciliation" replaced a function of the app. This made the store report a change that was not real, so the browser sometimes got two messages instead of one. The test now holds the file read instead, like the test next to it.

Only `src/test/server-duplicate-repair.test.ts` changed. In the same loops, side by side, the old test failed in 2 of 150 runs and the new one in none. The new test also notices the bug from BACK-568, which the old one let through. The app itself is not affected. Types, Biome and all 8 tests in this file pass on a Mac. CI runs this file only in its Linux job, and I did not run it on Linux.
<!-- SECTION:FINAL_SUMMARY:END -->
