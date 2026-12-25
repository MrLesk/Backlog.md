---
id: BACK-1070
title: >-
  Name the checkout when a task command cannot read another worktree of the
  repository
status: Done
assignee:
  - '@claude'
created_date: '2026-12-16T02:00:48Z'
updated_date: '2026-12-16T07:31:16Z'
field_updated_at:
  status: '2026-12-16T02:15:54.584Z'
  assignee: '2026-12-16T02:02:50.241Z'
  content: '2026-12-16T07:31:16.237Z'
labels: []
dependencies: []
references:
  - src/git/record-reader.ts
  - src/core/record-ids.ts
  - src/core/backlog.ts
modified_files:
  - src/test/cli-task-view-edit.test.ts
  - src/test/cli-doc-restore-delete.test.ts
  - src/git/record-reader.ts
  - src/core/record-ids.ts
  - src/core/backlog.ts
  - src/test/worktree-task-id-allocation.test.ts
  - src/test/worktree-refresh.test.ts
  - src/git/operations.ts
  - src/test/git.test.ts
  - src/server/record-routes.ts
  - src/test/server-records-2-0.test.ts
type: bug
ordinal: 649000
workflow_history:
  - at: '2026-12-16T02:00:51Z'
    status: To Do
  - at: '2026-12-16T02:02:50Z'
    from: To Do
    status: In Progress
  - at: '2026-12-16T02:15:51Z'
    checked: {ac: [1, 2, 3, 4, 5], dod: [1, 2, 3]}
  - at: '2026-12-16T02:15:54Z'
    from: In Progress
    status: Done
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Task commands read every linked worktree of the repository to check IDs and assignments. When another Git command adds, removes or commits in one of those worktrees during the read, the command fails with a reason that points elsewhere: that the project root or active branch refs kept changing, Git's 134-line usage text for git diff --no-index, a shared Git lock that cannot be found, or "not a git repository" without the worktree's path. When the forced fetch for new IDs or assignments fails because another Git process holds a ref lock, the message blames the connection and hides Git's reason. Reproduced in a scratch repository: 16 of 30 task edits failed while worktrees were added and removed. Investigation notes: /private/tmp/claude-501/s/454321329937/scratchpad/silent-edit-exit/findings.md.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 When a task command cannot read another worktree of the repository, it names that worktree's path and says to run the command again when the other Git command has finished.
- [x] #2 No Git usage text is printed, and the message no longer says that the project root kept changing when a worktree was added or removed.
- [x] #3 When the fetch for new IDs or assignments fails, Git's own reason is printed with Backlog's message.
- [x] #4 The command still fails and writes nothing, as before.
- [x] #5 A test covers a linked worktree that cannot be read: exit code 1, the worktree's path is named, and no usage text appears.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. src/git/record-reader.ts: add WorktreeUnreadableError next to WorktreeChangedError. In captureRecordTips, catch a failed read of another worktree (getGitCheckout and readStableDirectories) and rethrow it with that worktree's path and the advice to try again when the other Git command has finished. Keep the original error as cause.
2. src/core/record-ids.ts collect: give a failed read of another checkout the same error, so ID allocation for task create names the worktree too. Errors from the current checkout keep their own message.
3. src/core/backlog.ts: replace "Project root or active branch refs kept changing while tasks were loading" with a sentence that names branches or worktrees. In refreshRemoteRefsForTaskRead, print Git's reason on the line after the forced-fetch message.
4. Wording only: the commands still fail closed and write nothing. No retries, no skipped worktrees.
5. Tests first, shown failing before the change: in src/test/cli-task-view-edit.test.ts, task edit with a linked worktree whose .git file points at a missing gitdir (exit 1, the worktree's path and the try-again advice on stderr, no usage text, task file unchanged). In src/test/cli-doc-restore-delete.test.ts, the failing-fetch test also expects Git's reason (the missing remote's path).
6. Verify: check:types, bun run check ., the two focused test files and the worktree test files. Rerun the scratch churn and ref-lock reproductions with this worktree's CLI. Codehygiene review of the changed lines.

7. Added during implementation: a test in src/test/worktree-task-id-allocation.test.ts, because task create names the worktree through RecordIds.collect, not through the scan the edit test covers.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Wording only: the commands still fail closed and write nothing. No retries, no skipped worktrees.
- src/git/record-reader.ts: the new WorktreeUnreadableError names the worktree and keeps the original error as cause. captureRecordTips throws it when another worktree cannot be read, so every command that scans worktrees reports it (task edit, doc and decision edit, the branch watcher).
- src/core/record-ids.ts: RecordIds.collect throws the same error when it cannot read another checkout, so ID allocation for task create names the worktree too. Errors from the current checkout keep their own message.
- src/core/backlog.ts: the snapshot message names branches or worktrees instead of the project root. A failed forced fetch prints Git's reason on the line after Backlog's sentence.
- The advice says "Try again when that command has finished" instead of "run this command again", because the same message reaches the browser and the terminal UI. It matches the existing "Try again when Git and file moves have finished."
Evidence:
- Three tests failed before the change and pass after it. The CLI edit test (before the fix: "Cannot locate the shared Git lock for <worktree>. Check the checkout before writing."). The create test, which fails the same way when only the record-ids.ts change is taken out. The failing-fetch test (before the fix: no Git reason).
- bun run check:types, bun run check . and 126 tests in 6 focused files pass. The full suite was not run here; the coordinator's final check runs it.
- Scratch repository with this branch's CLI, while worktrees were added and removed: 4 of 10 edits failed. Each printed one of the new sentences plus "No changes were applied.", with no usage text, and none of them wrote anything. With refs/remotes/origin/main.lock held, task edit -a printed Git's "cannot lock ref … Another git process seems to be running in this repository" under Backlog's sentence.

Review fixes, second round:
- src/core/record-ids.ts: only the Git reads of another worktree (its changed files and its task lists) become "Cannot read the Git worktree". A malformed document or decision there keeps its own message, which names the file. Before this fix, decision create and doc create blamed the worktree and lost the file name.
- src/git/operations.ts: withoutUrlCredentials removes the user name, password or token from every URL in a failed Git command's message, so a token in a remote URL is never printed in the terminal or returned to the browser.
- src/core/backlog.ts: the fetch reason is trimmed, so no empty line appears before "No changes were applied." A missing decision throws DecisionNotFoundError with one message, "Decision not found: <id>", for update, accept, reject and supersede. Update used to say "Decision <id> not found".
- src/server/record-routes.ts: the decision routes answer 404 "Decision not found" for DecisionNotFoundError only. Before, any message containing "not found", such as Git's "repository ... not found" after a failed fetch, became "Decision not found".
- src/git/record-reader.ts: the worktree message ends with "If no Git command is running, check the worktree with git worktree list, or run git worktree repair.", for a worktree that stays broken, for example after the main folder moved.
Evidence, second round:
- Failed before the fix and pass after it: a malformed decision in a sibling worktree (before: "Cannot read the Git worktree at ..." without the file), and the browser supersede route with a failed fetch (before: 404 "Decision not found").
- Scratch repository whose origin URL held a token, against a local server answering 401: before, task edit -a and task create printed the token in "could not read Password for ..."; after, the URL is printed without it. Both exit 1 and write nothing.
- bun run check:types, bun run check . and 211 tests in 11 focused files pass. The full suite was not run here.

Final review confirmed that shared worktree reads retry a concurrent edit. Preserve that signal while identifying unreadable sibling worktrees.

Windows CI job 153237940054 reported Git using forward slashes where Windows uses backslashes. Format the checkout path with the native path separator and keep the exact message assertion.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Task commands now say which worktree they could not read. When another worktree of the repository is half added, half removed or busy, task edit, task create and the other commands that scan worktrees print "Cannot read the Git worktree at <path>. Another Git command may be adding, removing or committing in it. Try again when that command has finished. If no Git command is running, check the worktree with git worktree list, or run git worktree repair." Before, they printed Git's usage text, "not a git repository" without a path, or a shared Git lock that cannot be found. A malformed document or decision in another worktree still names its file. The snapshot error names branches or worktrees instead of the project root, and a failed forced fetch prints Git's own reason, with any user name, password or token removed from URLs. The browser's decision routes answer "Decision not found" only when the decision is missing. The commands still fail and write nothing, as before.

Verified by five tests that failed before the change, check:types, bun run check ., 211 focused tests, and scratch reproductions with worktrees added and removed and with a token in the remote URL. Not done: documents and decisions keep their own message, "The project changed repeatedly while reading documents and decisions. Try again." Whether to skip worktrees that are still being set up stays with the maintainer.
<!-- SECTION:FINAL_SUMMARY:END -->
