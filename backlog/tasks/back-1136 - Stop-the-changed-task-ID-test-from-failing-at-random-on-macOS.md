---
id: BACK-1136
title: Stop the changed task ID test from failing at random on macOS
status: Done
assignee:
  - '@claude'
created_date: '2026-12-24T21:57:32Z'
updated_date: '2026-12-24T22:03:35Z'
field_updated_at:
  status: '2026-12-24T22:02:53.035Z'
  content: '2026-12-24T22:03:35.760Z'
labels: []
dependencies: []
references:
  - src/test/content-store.test.ts
priority: low
type: bug
ordinal: 693000
workflow_history:
  - at: '2026-12-24T21:57:36Z'
    status: In Progress
  - at: '2026-12-24T22:02:53Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The test "removes a watched task by exact path after its frontmatter identity changes" in src/test/content-store.test.ts fails at random on a Mac. On 24 December 2026 it failed in 17 of 300 runs, with and without other changes, always by reaching its time limit. So a full local test run can end red for this reason alone, and the message does not say which step got stuck.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The test passes in 150 runs in a row on macOS, in the same parallel loops in which the old test failed
- [x] #2 The test fails when the store ignores an ID that was edited inside a task file, for each kind of file event that the store handles
- [x] #3 The task records why the old test failed at random and why its check of the deleted file was removed
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Record the raw file events in the old test to see which step gets no event.
2. Break the code on purpose in scratch copies to see what the old test really proves.
3. Keep the half that no other test covers, the edited ID, and send the file event from the test itself. Remove the half about the deleted file.
4. Run the old and the new test side by side in the same loops.
5. Run types, Biome, codehygiene and the tests.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
**Why the old test failed at random.** The test edited a task file 0.2 ms after the last file watcher had started. macOS sometimes reports nothing for an edit at that moment (BACK-1123 describes this gap and closes it for the app itself). The test then waited until its time limit. 125 runs with every raw file event written down:

| Edit | Runs without any file event |
| --- | --- |
| Right after the start, like the old test | 5 of 125 |
| 150 ms later | 0 of 125 |

**What the old test really proved.** Its name said that a deleted file removes its task by path. That is the function `removeWatchedTask`. On macOS only 10 of 120 deletions reached this function. In the other runs the store found the missing file with the check that it runs every second, because some systems leave out delete events. So the test also passed in a scratch copy that removes the task by ID instead of by path.

Its first half was useful: it was the only one of 624 tests in 30 files that failed when the store ignored an ID edited inside a file.

**Fix.** The new test keeps only this first half. It sends the file event itself with `captureWatchCallbacks`, like other tests in this file, so no event can get lost. It covers both kinds of event, because the store handles "change" and "rename" in separate functions (cognitive score 6 each).

**Why the check of the deleted file is gone.** `removeWatchedTask` has a cognitive score of 4, so our rule asks for no unit test. An error there would also stay on the screen for only about a second, until the regular check.

**Proof on macOS.** 5 loops of 30 runs, old and new test at the same time:

| 150 runs each | Failed |
| --- | --- |
| Old test | 7 |
| New test | 0 |

The new test fails in scratch copies in which the store ignores the edited ID after a "change" event, ignores it after a "rename" event, or keeps the old ID next to the new one.

**Other tests with real file events in this file.** Four tests create or delete a file right after the start. That changes the time of the folder, so the check every second finds it even when the event is lost. They passed 100 of 100 runs and are unchanged.

Modified files: src/test/content-store.test.ts
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
The old test edited a file right after the file watchers had started. macOS sometimes loses the event for such an edit, so the test waited until its time limit. The new test "replaces a task ID that was edited inside its file" sends the event itself and covers both kinds of file event.

The check of the deleted file is removed. It proved nothing, because the test also passed when the code looked for the task by ID instead of by path.

Only `src/test/content-store.test.ts` changed. In the same loops, side by side, the old test failed in 7 of 150 runs and the new one in none. Types and Biome pass, and so do all 2,176 tests in `src` on the Mac where the old test failed.
<!-- SECTION:FINAL_SUMMARY:END -->
