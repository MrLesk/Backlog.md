---
id: BACK-1123
title: Show file edits made right after a live session starts
status: Done
assignee:
  - '@claude'
created_date: '2026-12-24T18:04:50Z'
updated_date: '2026-12-24T18:31:12Z'
field_updated_at:
  content: '2026-12-24T18:24:57.466Z'
  status: '2026-12-24T18:31:12.749Z'
labels: []
dependencies: []
references:
  - src/core/content-store.ts
  - src/core/backlog.ts
modified_files:
  - src/core/backlog.ts
  - src/test/task-watcher.test.ts
priority: low
type: bug
ordinal: 688000
workflow_history:
  - at: '2026-12-24T18:04:52Z'
    status: In Progress
  - at: '2026-12-24T18:22:13Z'
    checked: {ac: [1, 2, 3, 4], dod: [1, 2]}
  - at: '2026-12-24T18:24:57Z'
    checked: {dod: [3]}
  - at: '2026-12-24T18:31:12Z'
    from: In Progress
    status: Done
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
On macOS the terminal UI and the browser can miss an edit inside a file that is made right after they start. The old text then stays on screen until something else changes. Few people edit a file in that moment, but the test "hides marked documents from live reads and search while keeping their IDs reserved" does. It failed in 10 of 115 runs on a Mac, which costs every agent that runs the suite time. In CI it runs only on Linux, where it passed all 210 times.

The event is lost, not dropped by our code. On macOS all file watchers of a process share one event stream. Each time a watcher for a new folder is added or closed, that stream is replaced by a new one that reports only what happens from then on. Edits from about 50 ms before to 15 ms after that moment can be lost, in every watched folder. A session starts five watchers in a row. In a Git project the first branch check starts more of them about one second later, so the gap opens a second time. The check that runs once a second compares only folder times, and an edit inside a file does not change the time of its folder. Tasks, documents and decisions all have the gap.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 A task, document or decision file edited right after the terminal UI or the browser starts shows the edit within a few seconds, also when the system never reports it
- [x] #2 The files are read again only once per session. An idle session does not keep reading them
- [x] #3 Linked files, linked folders and folder loops inside the backlog folder keep working in a live session
- [x] #4 The test that hides marked documents passes at least 100 repeated runs on macOS with its timeouts unchanged
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Add a test that fails first. Its watchers never report an event. It edits a task, a document and a decision at the moment the last watcher of a session starts. The edits must still show, and an idle session must not keep reading.
2. In startLiveUpdates(), read all records once more after the first branch check. At that point every watcher of the session has started. Use the existing refreshTasks() and refreshContentRecords().
3. Say in the comment why this read is needed.
4. Repeat the measurements: the script at 0 and 300 ms, the named test at least 100 times, bursts of edits around the first branch check, the reads of an idle session, and links and loops. Then run the full suite.

Tried first and dropped: letting the first folder check in ContentStore.checkWatchedDirectories() read everything. It is one line shorter, but it runs a few milliseconds before the first branch check starts its watchers. In that window it still lost 3 of 36 edits.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Where the edit gets lost: 6,000 edits, one per millisecond, in a folder that Bun watches. Without a watcher change 0 were lost. When another folder was added to the watch 1,398 were lost, and when one was closed 1,435. All of them were made between 51 ms before and 14 ms after that moment. Watching a folder again that is already watched lost 0. Bun 1.5.0 is the newest version. A comment in its source says that a new stream starts without the past on purpose, so an update will not help. Linux starts a watch before watch() returns, so it has no such gap.

Before and after the change, on the same Mac:
- Measuring script, edit at 0 and 300 ms: 20 and 4 of 60 missed before, 0 of 360 after.
- Named test: 12 of 200 runs failed before, 0 of 200 after.
- One edit per millisecond around the first branch check, project with an extra worktree: 315 of 600 missed before, 0 of 1,800 after.
- Real terminal UI, edits around the first branch check: 33 of 360 stayed old on screen before, 0 of 360 after.
- Real browser server, edit without any event: the page was never told before (6 of 6), after the change it was told within 1.2 s.
- Idle for 14 s with 305 and with 10,000 tasks: one extra read about 1 s after the start, then none.
- Links, linked folders, a folder loop and a broken link: same records as before, no repeated reads.

Cost of the extra read, once per session: about 65 ms with 305 tasks, 0.3 s with 10,000 tasks, 1.1 s with 92 branches and 10 worktrees. It runs in the background. The longest pause of the interface was 23 ms, or 90 ms with 10,000 tasks.

Not covered: the same short gap can open again later when a new folder is watched, for example when a worktree is added or another project is opened. The workspace overview has its own watchers and its own gap at the start.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
A terminal UI or browser session now reads all records once more after its first branch check. An edit made right after the start shows on screen, also when macOS never reported it.

Cause: on macOS Bun replaces its single event stream whenever a folder is added to the watch, and edits made in that moment are never reported. A session adds folders at its start and, in a Git project, again about one second later. The first branch check adds the last ones, so the extra read comes after it. There is no new setting and no change for Linux beyond the one extra read.

Verification: the measuring script missed 24 of 120 edits before and 0 of 360 after. The named test failed 12 of 200 runs before and 0 of 200 after, with its timeouts unchanged. A new test edits a task, a document and a decision when the Git watchers start and fails without the change. Types, Biome and the full suite pass. The real terminal UI and browser server were checked with compiled binaries.

Limit: a folder that is watched later, for example after a worktree is added, can open the same short gap again.
<!-- SECTION:FINAL_SUMMARY:END -->
