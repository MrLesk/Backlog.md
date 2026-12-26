---
id: BACK-1148
title: Keep reads working while another program saves records
status: Done
assignee:
  - '@claude'
created_date: '2026-12-26T01:32:24Z'
updated_date: '2026-12-26T14:12:53Z'
field_updated_at:
  status: '2026-12-26T04:04:58.200Z'
  content: '2026-12-26T14:12:53.604Z'
labels: []
dependencies: []
references:
  - https://github.com/MrLesk/Backlog.md/issues/1416
  - src/file-system/stable-read.ts
  - src/git/record-reader.ts
modified_files:
  - src/file-system/stable-read.ts
  - src/file-system/operations.ts
  - src/git/record-reader.ts
  - src/core/content-reader.ts
  - src/core/backlog.ts
  - src/core/upgrade-v1.ts
  - src/test/stable-read.test.ts
  - src/test/worktree-refresh.test.ts
  - src/test/shared-branch-task-loader.test.ts
  - src/test/cli-upgrade-v1.test.ts
  - src/core/content-store.ts
  - scripts/run-ci-tests.ts
  - src/types/index.ts
priority: medium
type: bug
ordinal: 698000
workflow_history:
  - at: '2026-12-26T01:32:26Z'
    status: In Progress
  - at: '2026-12-26T04:04:58Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3, 4], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Lists, searches and views stop with "Record files kept changing during the read" when another program keeps saving records. Every save changes the modification time of its folder, and a read starts again when that time changes. In a project with 6,747 tasks one read takes longer than the pause between two saves. The read then never finishes and stops after 10 seconds. The same happens when the saves are in another worktree. Issue 1416 reports it.

The read starts again on purpose. It must not show half of a Git checkout, and it must not show a moved record twice or not at all. A save is different, because the file keeps its name. But a save can still hide its record for a moment: on some file systems, for example tmpfs on Linux, a folder listing can leave out a file that is replaced at this moment. A read that accepts saves must not lose such a record.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 A list, search or view finishes while another program keeps saving records in the same checkout
- [x] #2 It also finishes while another program keeps saving records in another worktree of the repository
- [x] #3 A read still starts again when a record is moved or removed, or when Git changes the checkout during the read
- [x] #4 An edit still refuses a record that changed since it was read
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. `readStableDirectories` remembers HEAD, the Git index, the folder times and the names of the Markdown files before a read. It accepts the result when nothing changed, or when HEAD is the same and no file name is gone. A changed Git index starts the read again once.
2. HEAD and the index come from the checkout that has the record files. That is not always the checkout of the project root, because `backlog` can be a link. When Git cannot tell, the read keeps the strict rule from before. Locks and edits keep using the checkout of the project root.
3. A Git lock or a running move at the end of a read is waited for. The finished read is kept. In a checkout that only reads use, a Git lock that is older than two seconds does not stop the read, because it can belong to an open commit editor.
4. Every read lists its folders twice, because some file systems can leave out a file that a save replaces at this moment.
5. One shared comparison next to `captureRecordTips` does the same for other worktrees. Task lists and documents use it. The published fingerprint is the one from before the read, so the next read notices the saves.
6. Edits keep the strict rule for other worktrees. The 1.x upgrade records its completion only after a read during which no file changed.
7. Requests to the browser server share a running read, as before. A request reads once more only when something changed since that read started, so that it shows every save from before the request.
8. Regression tests: a save during every read, a save in another worktree for tasks and for documents, a move, a removal, a branch switch, an index change, a linked backlog folder, `filesystem_only`, a Git that cannot help, an open commit editor, a commit hook, and requests that share a read. Measure the real program before and after.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
**What changed.** A read accepts its result when other programs only saved or created records during it. A save keeps the file name, so the result has the old or the new text of that record. The read still starts again when a file name is gone or when Git switched the branch. A change of the Git index starts it again once, because it can be half a pull or just a commit.

- `src/file-system/stable-read.ts` has this rule for the files of one checkout. When a Git lock or a move is still there at the end, the read waits for it and keeps its result. There is always time for a second attempt, also when the first one took longer than 10 seconds.
- `getRecordCheckouts` in `src/file-system/operations.ts` finds the checkouts that have the record files. Only their HEAD and index show that Git replaces these files. The backlog folder, or one folder in it, can be a link into another repository or worktree, or a repository itself. With `filesystem_only: true` a read watches the checkout too, because Git can still replace the files. When Git cannot tell, the result is `"unknown"`, and the read keeps the strict rule from before: every change of the folders starts it again. Locks and edits keep using `getGitCheckout` of the project root.
- A checkout that only reads use must not stop a read. When Git holds its lock there for more than two seconds, for example while the editor of `git commit -a` is open, the read goes on with the strict rule. In the checkout of the project, a read waits for the lock as before.
- `onlySavesBetween` in `src/git/record-reader.ts` is the same rule for other worktrees. Task lists and documents share it. The stored fingerprint is the one from before the read, so the next read shows a save that happened during this one.
- Every read lists its folders twice, with `listMatchingFiles` or `listCompletely`. On some file systems a listing can leave out a file that a save replaces at this moment. On Linux with tmpfs this hid a task in 84 of 8,257 reads. With two listings it was 0 of 5,849.
- Requests to the browser server share a running read, as before. A request that joins an older read reads once more, but only when something changed since that read started. So it shows every save from before the request (the limits name one exception), and constant saves cannot make it wait again and again. Requests for documents and decisions that joined the same read share this check. `refreshLocalTaskCorpus` does this for tasks, `readLibraryRecords` for documents and decisions, and `refreshTasksForTaskRead` for the tasks of other branches and worktrees.
- A read of documents watches their subfolders too, because a save in a subfolder does not change the folder above it.

**The real program before and after.** Project of issue 1416: 6,747 tasks and 413 documents, 264 MB, on a busy Mac. "Fails" means that the command stops with an error, mostly after 10 to 12 seconds.

| Command, and how often another program saves | Before | After |
| --- | --- | --- |
| `task list`, every 0.25 s | 2 of 7 runs fail | 0.3 to 2.0 s |
| `task list` on slow processor cores, every 0.25 s | 5 of 5 runs fail | 1.0 to 10.3 s |
| `task list` and `task view`, every 0.05 s | 6 of 6 runs fail | 0.3 to 2.0 s |
| `doc list` and `doc view`, every 0.02 s | 4 of 4 runs fail | at most 0.4 s |
| `task edit`, every 0.05 s | 4 of 4 runs fail | 0.4 to 0.6 s |
| `task list`, every 0.05 s in another worktree | 4 of 4 runs fail | 1.1 to 3.6 s |
| `doc list`, every 0.02 s in another worktree | 3 of 3 runs fail | 0.1 to 0.4 s |
| `search`, every 0.05 s, here or in another worktree | 4 of 4 runs fail | works, as slow as without saves |
| Browser, five requests at once, every 0.25 s in another worktree | 7 of 9 rounds are cut off | 10 of 10 rounds finish |

Without other programs the times are almost the same: `task list` 0.33 s before and 0.34 s after, with branch checks 1.17 s and 1.18 s, `doc list` 0.04 s and 0.04 s, five browser requests at once 1.37 s and 1.25 s, with branch checks 1.43 s and 1.44 s (medians of 10 to 20 runs in turn). With 19 other worktrees, five requests at once in a small project need 0.6 s instead of 0.4 s, because the requests that joined a read look at all worktrees once more.

A stress test read 400 tasks 1,583 times while another program saved them 19,584 times and moved one of them 1,720 times. No read was wrong when the task moved once during it. 18 reads missed the task because it moved away and back during that one read, which the limits name. Without the comparison of file names, 51 reads with a single move were wrong too.

Git also replaced the files during reads in the special setups: a linked backlog folder, only a linked `tasks` folder, a backlog folder that is a repository, and `filesystem_only: true`. All 120 lists during a `git pull` were right, and all 125 lists during constant branch switches. When a read watches only the checkout of the project root, 44 of 155 lists had missing or old records.

A task or a document was saved 580 times and then requested from the browser server, while other requests were running. The save was in the same checkout, or in the only other worktree. The answer always had the new text.

**Decisions**
- Edits use the new rule for the files of their own checkout. The locks and the comparison with the saved text protect the write, as before. When two programs took the same task at the same moment during constant saves, there was always one winner (25 of 25 rounds in one checkout, 12 of 12 in two worktrees).
- Edits keep the strict rule for other worktrees. A test shows why: with the new rule, two worktrees can assign the same task to two people, and an old document can replace a newer one.
- The 1.x upgrade accepts saves too, because it reads all records before every command until it is finished. It records the completion only after a read during which no file changed. In a busy project the next command tries again, and `init` stops with a message. In 2,671 runs with moves or branch switches at random moments, no upgrade finished while a record had an old field. When the upgrade does not wait for a quiet read, this happens in 126 of 948 runs of the hardest cases.
- A read in a checkout that only reads use does not wait for an open commit editor. All 28 lists with an editor that opened before or during the read came at once, with `filesystem_only: true` and with a linked backlog folder. With a wait of 10 seconds, 8 of 12 lists stopped or took that long.
- With `filesystem_only: true` in a Git repository, a command asks Git once where HEAD and the index are, with a local `git rev-parse`. Before, it did not start Git. Outside a Git repository it still does not.
- In a Git hook, the variables of the hook make Git answer for the repository of the hook, also in another repository. So when the record files are in another repository, the answer is `"unknown"`, and the read keeps the strict rule from before. Asking Git without these variables would need a second way to start it, for a rare case that works as before. 720 commands in real hooks, in five folder setups, gave the same results as before, and none was more than 2 seconds slower.

**Limits**
- With branch checks on, an edit still needs a moment without saves in the other worktrees. With a save every 0.25 s in another worktree, 19 of 22 edits stopped with an error on the busy Mac. Before, it was 18 of 22, measured at the same time.
- Three results of a list can be wrong for a moment. The next list is right again.
  - A record that is created and then moved during one read can be there twice. This happened with 2 of 159 such records.
  - A record can be missing when another program removes or moves its file and puts it back during the read. With a program that saves in this way 10 times per second, 1 of 875 reads missed a record. Backlog itself replaces the file at once.
  - A list can be half old and half new when Git replaces files in two attempts of one read. Only the first change of the Git index starts the read again.
- When the record files are in another checkout, or with `filesystem_only: true`, a read waits up to two seconds for a Git command that has just started. When Git needs longer or cannot tell, and in a Git hook when the record files are in another repository, the strict rule from before is used. Then constant saves can still stop the read, and a list during a long branch switch can be incomplete.
- In a normal project, every command still stops after 10 seconds while the editor of `git commit -a` is open, because Git holds its lock until then. This is the same as before.
- Requests to the browser server also share one look at all other worktrees, as before. When a task is saved after the look passed its worktree, a request that joins this look can show the old text, or stop with "The linked checkout changed. Reload this record". With 19 other worktrees and constant requests this happened after 55 of 110 saves. Before, it was 75 of 170.
- With 2,000 folders of documents, `doc list` takes about twice as long, because every read looks at all these folders. On the busy Mac it was 1.6 s instead of 0.7 s, and 0.11 s instead of 0.09 s with 100 folders.
- When a document moves out of a subfolder in another worktree during a read, one list can miss it. Only the folders above are watched there.
- A task list with branch checks still fails when another worktree commits about 7 times per second. With one commit per second it works. This is the same as before.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Lists, searches and views now finish while another program keeps saving records, in the same checkout and in another worktree. A save keeps the file name, so a read accepts it. A read still starts again when a record was moved or removed, or when Git changed the checkout that has the record files, also when `backlog` is a link or with `filesystem_only: true`. Edits still refuse a record that changed since it was read. A request to the browser server shows every save from before the request in its own checkout, also when it shares a running read. The notes name the limits.

In the project of issue 1416, `task list` works in all runs where it often stopped with an error after 10 seconds. The regression tests fail without the change. Types, Biome, Code Hygiene for the changed lines and the tests of the changed files pass on macOS. `src/test/stable-read.test.ts` is also in the list of tests that CI runs on Windows. The full test run is left to CI.
<!-- SECTION:FINAL_SUMMARY:END -->
