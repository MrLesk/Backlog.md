---
id: BACK-1143
title: Finish the 1.x upgrade when a record file is moved at the same time
status: Done
assignee:
  - '@claude'
created_date: '2026-12-25T15:00:15Z'
updated_date: '2026-12-25T21:26:58Z'
field_updated_at:
  status: '2026-12-25T19:34:08.432Z'
  assignee: '2026-12-25T15:06:13.329Z'
  content: '2026-12-25T21:26:58.915Z'
labels: []
dependencies: []
references:
  - https://github.com/MrLesk/Backlog.md/issues/1411
  - src/core/upgrade-v1.ts
  - src/file-system/stable-read.ts
modified_files:
  - src/core/upgrade-v1.ts
  - src/file-system/operations.ts
  - src/test/cli-upgrade-v1.test.ts
priority: medium
type: bug
ordinal: 696000
workflow_history:
  - at: '2026-12-25T15:00:24Z'
    status: To Do
  - at: '2026-12-25T15:06:13Z'
    from: To Do
    status: In Progress
  - at: '2026-12-25T17:01:16Z'
    checked: {ac: [1, 2, 3, 4], dod: [1, 2, 3]}
  - at: '2026-12-25T17:29:02Z'
    unchecked: {ac: [4]}
  - at: '2026-12-25T19:34:08Z'
    from: In Progress
    status: Done
    checked: {ac: [3, 4]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The first 2.0 command in a 1.x project upgrades its records. When another program moves a task file at that moment, for example from `tasks` to `completed`, the command stops with "Cannot upgrade <path>: ENOENT: no such file or directory". Nothing is upgraded, and every command stops the same way until the files no longer move. Issue 1411 shows this with a script that moves 400 task files.

The upgrade lists all record files first and then reads them one by one. A file that moved in between is gone from its old path. The normal reads of 2.0 already handle this: when files moved during a read, they list the folders again.

The report suggests to skip the missing file. That would lose data: the project is then marked as upgraded, so the moved task keeps its 1.x `project` field and never gets the label for it.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 A task, draft or document that moves to another backlog folder while the upgrade reads the files no longer stops the command
- [x] #2 The moved record is upgraded at its new place
- [x] #3 A file that stays unreadable, for example without read permission or with invalid text, still stops the upgrade, and the message names the file
- [x] #4 The upgrade never records its completion while a record still has its 1.x fields because it moved
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. `src/core/upgrade-v1.ts`: separate the three steps of the upgrade: read all records, plan the changes, write them. Only the read runs inside `readStableDirectories()`. It reads everything again when files moved during the read, and it waits while Git updates the checkout.
2. Repeat the three steps until a round finds nothing to change, and record the completion only then. Skip a record that moved or changed before its own write. When Git switches the branch during a write, end the round. The next round finds every record at its current place. Stop with a message after ten rounds.
3. Keep the error code of a missing file on the `Cannot upgrade <path>` error. The shared tool needs the code to see that a file moved. Every other error stops the command as before.
4. Read 32 files at once. A slow read would use up the 10 seconds of the shared tool in a large and busy project.
5. `src/file-system/operations.ts`: one method names the folders of all tasks, drafts and documents, with the subfolders of documents. One error class says that Git switched the branch during a write.
6. `src/test/cli-upgrade-v1.test.ts`: move records during the read and during the writes, and check them at their new place. Check also that the command stops at a real write error, at a link that breaks, and when a file never stops moving.
7. Prove it with real processes before and after, compare projects where nothing moves, run the checks, and review the change.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
**What changed.** The upgrade works in rounds: read all records, plan the changes, write them. It records the completion only when a round finds nothing left to change. The read uses `readStableDirectories()`, like the normal lists. When files move during the read, or while Git switches the branch, it starts again. A record that moved or changed before its own write is skipped, and the next round upgrades it at its new place. Every other error stops the command as before.

**Proof with real processes.** Another program moved files during the first command, and then every record was checked. Number of first commands that worked:

| Moved files | Before | After |
| --- | --- | --- |
| 400 tasks, one every 4 ms (issue 1411) | 0 of 6 | 18 of 18 |
| 300 documents, one every 4 ms | 0 of 4 | 12 of 12 |
| 300 drafts, one every 4 ms | 0 of 4 | 12 of 12 |
| 100 tasks, one every 30 ms | 0 of 4 | 20 of 20 |
| 40 archived tasks, one every 12 ms | 0 of 20 | 80 of 80 |
| 40 tasks, with `git switch` | 1 of 16 | 24 of 24 |

With one move at a random moment, the old version recorded the completion in 77 of 4,500 runs while a record had an old field. The new version never did this in 33,000 runs.

**Speed.** With 265 MB of Markdown, the first command takes 3.7 s (before 4.1 s) and up to 1.1 GB of memory (before 0.7 GB).

**Limits**
- A file that moves between the last check of its write and the replace can exist at both places afterwards, both without old fields. Every 2.0 edit has this moment. `task list` reports a doubled task, only `doctor` reports a doubled document, and nothing reports a doubled draft.
- For a finished task from the archive, the command stops at that moment and names both files. The one in `completed` can still have its old fields. When a person deletes one of the two files, the next command finishes the upgrade. Moving such a task before rewriting it avoids this, but it lost the file in 4 of 15,573 runs in which another program copied it to `completed` and deleted the old one.
- When files never stop moving, the command stops with a message, also in a small project: after 10 seconds without a quiet moment for the read, or after ten rounds.
- With `filesystem_only: true`, the read does not look at Git. A `git switch` at that moment can still hide records, which then keep their 1.x fields, as before.
- A leftover `.git/index.lock` now also stops `init`.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
The first 2.0 command now finishes the 1.x upgrade while another program moves record files. The upgrade reads, plans and writes in rounds until nothing is left to change. Only then it records the completion, so no moved record keeps its 1.x fields.

The reported case works in 18 of 18 runs (before 0 of 6). 70 small 1.x projects where nothing moves were upgraded with both versions: files and exit codes are the same, except for the leftover Git lock named in the notes. Types, Biome, Code Hygiene, the 24 upgrade tests and 191 tests around them pass. The full test run is left to CI.
<!-- SECTION:FINAL_SUMMARY:END -->
