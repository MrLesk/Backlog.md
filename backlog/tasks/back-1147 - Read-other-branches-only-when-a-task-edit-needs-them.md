---
id: BACK-1147
title: Read other branches only when a task edit needs them
status: Done
assignee:
  - '@claude'
created_date: '2026-12-26T01:32:20Z'
updated_date: '2026-12-26T12:59:39Z'
field_updated_at:
  status: '2026-12-26T02:29:21.361Z'
  content: '2026-12-26T12:59:39.226Z'
labels: []
dependencies: []
references:
  - https://github.com/MrLesk/Backlog.md/issues/1425
  - src/core/backlog.ts
  - src/core/task-loader.ts
modified_files:
  - CLI-INSTRUCTIONS.md
  - README.md
  - >-
    groma/systems/backlog-md/containers/backlog-cli/components/cross-branch-loading.md
  - src/core/backlog.ts
  - src/core/task-identity-index.ts
  - src/core/task-loader.ts
  - src/git/record-reader.ts
  - src/test/worktree-refresh.test.ts
  - src/core/content-reader.ts
  - src/git/operations.ts
priority: medium
type: bug
ordinal: 698000
workflow_history:
  - at: '2026-12-26T01:32:24Z'
    status: In Progress
  - at: '2026-12-26T02:29:21Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3, 4, 5], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
With `check_active_branches: false`, Backlog promises to read only the current checkout. Adding a web link to a task still reads every local branch. In a test project with 300 tasks and 400 other branches this takes 3.3 seconds instead of 0.06. It can also refuse the edit, because another branch has different text for the same task. Assigning a task and changing its dependencies cost the same time. Issue 1425 reports it.

The scan came with BACK-956. It stops two people from taking the same task in two worktrees, and it finds a dependency cycle that goes through another branch. These two checks must stay. A reference is never checked against another task, so it needs no scan. An assignment needs only the copies of one task. Only a new dependency needs all tasks, because a cycle can go through any of them.

The check for a new dependency can also fail for no reason. The first new dependency after the start of the browser is refused with `Cannot verify this change while Git objects are missing from a branch.`, although nothing is missing.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 With branch checks off, changing references and removing dependencies read only the current checkout
- [x] #2 With branch checks off, assigning a task reads only the copies of that task on other local branches and worktrees, and a task that someone holds there stays protected
- [x] #3 With branch checks off, adding a dependency still finds a cycle that goes through another local branch
- [x] #4 With branch checks off, different text on another branch neither refuses nor changes an edit in this checkout
- [x] #5 The documentation says which edits still read other branches when branch checks are off
- [x] #6 With branch checks off, the first new dependency after the start of the browser is saved
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Measure the edits on unchanged main with 0, 100 and 400 other branches.
2. Ask for the full dependency check only when an edit adds a dependency. Keep the shared dependency lock for every link edit.
3. With branch checks off, read only the copies of the edited task for an assignment. Filter by the ID in the file name before any file content is read, with a reader of its own.
4. With branch checks off, use this checkout's task for everything else in the edit. Other branches add only the holder of the task and the time of that claim. Do this in one place for the edit command, the move to drafts and the terminal editor.
5. Keep the behavior with branch checks on.
6. Add regression tests with branch checks off. Prove that each one fails without the fix.
7. Explain once in the documentation which commands still read other local branches and worktrees. Correct the other places only where they are wrong now.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
`Core.loadTaskForEdit` in `src/core/backlog.ts` reads the task of an edit again under its lock. The edit command, the move to drafts and the terminal editor use it. With branch checks off it decides what to read from other local branches and linked worktrees:

- Nothing, when the edit does not assign the task and names no new dependency.
- Only the files that can be copies of this task, when the edit assigns it. `canBeCopyOf` in `src/core/task-loader.ts` has the rule: a file of another task in this checkout belongs to that task on every branch, so its content is not read. The ID in a file name does not decide, because a person can rename a file by hand.
- All tasks, when the edit names a new dependency, because a cycle can go through any of them. The move to drafts checks every dependency that the task keeps, so it reads all tasks for this check itself.

Everything else in the edit uses the text in this checkout. Other branches only say who holds the task and since when.

`TaskIdentityIndex.resolveHolder` finds the holder. Backlog links the copies of a task by path, creation time and history. A held file with the same ID that is not linked can still be a copy, for example when a merge kept the old and the renamed file, or when an old file has a creation date without a time. Then the assignment stops with `Task ID TASK-1 is ambiguous` and names the files. Only two known creation times that differ prove that the other file is another task. Its holder does not matter for an edit here.

`Core.updateDraftFromInput` follows the same rule for the dependencies of a draft. Backlog never combines drafts with other branches, so the rest of a draft edit did not read them before either.

**Seconds per edit, before and after.** Branch checks off, 300 tasks, every other branch changes 299 of them. Each value is the best one of 2 or 3 runs, except "Add a dependency" with 1,000 branches, which is one run.

| Edit | 0 branches | 100 branches | 400 branches | 1,000 branches |
| --- | --- | --- | --- | --- |
| Add a URL | 0.06 / 0.03 | 0.88 / 0.04 | 3.28 / 0.03 | 8.71 / 0.03 |
| Remove a dependency | 0.06 / 0.03 | 0.89 / 0.04 | 3.50 / 0.04 | 9.98 / 0.04 |
| Assign | 0.06 / 0.06 | 0.89 / 0.14 | 3.33 / 0.25 | 9.29 / 0.47 |
| Add a dependency | 0.06 / 0.06 | 0.86 / 0.82 | 3.34 / 3.34 | 9.02 / 8.66 |

Adding a dependency still reads all tasks, so it is not faster.

The browser sends the whole list when it removes one of several dependencies. With 400 branches this takes 0.03 seconds. Before, it took 1 to 2 seconds, and the first try after the start of the browser was refused.

**Refused edits.** With different text for the task on another branch, `--add-ref` and `--add-dep` stopped with `Task TASK-3 has different text here. Edit the displayed version on branch "work-0".` Both are saved now and keep the text of this checkout.

**First new dependency in the browser.** All reads of tasks in one program share a cache of file contents from Git. While a check waited for Git, a read of the local tasks emptied this cache. The check then missed files and refused the edit. Now each read in `GitRecordReader.hydrate` collects the contents that it needs itself, so no other read can take them away. With 400 branches, the first new dependency after the start of the browser is saved. With branch checks on and a limit in `activeBranchDays`, the same refusal was possible and is gone too.

**Remote branches.** With branch checks off, these checks read local branches and linked worktrees only. All reads in one program share the Git settings, and each read sets the ones that it needs. A read of the local tasks could switch remote branches on again while a check was waiting. The check then listed them too, and the browser refused an assignment because of a holder that exists only on a fetched branch. Now `captureRecordTips` takes this setting once at its start. `ContentReader.read` calls it several times and passes the value of its own settings.

**Protection.** Checked with the built program in two worktrees: a task that is held in the other worktree is not taken without `--take-over`, a take over also counts in the other worktree, a held file that can be a copy stops the assignment, and a cycle through the other worktree is refused.

**Tests.** `src/test/worktree-refresh.test.ts` has eleven new tests. Ten of them fail on the old code. The other one passes there, because the old code read everything. It guards a claim on a task whose file name has another ID. The test for a cycle across worktrees now also runs with branch checks off and covers a move to drafts. It passes on the old code too and guards that check.

**Decisions**

- A dependency is new when the task does not have it yet. The browser and the terminal editor send the whole list, so a check for "the list is not empty" would still read all branches when one of several dependencies is removed.
- A reader for one task has its own cache. A cache does not know which files a reader left out, so sharing it could hide the other tasks from the next full check.
- All other reads keep the shared cache. A cache for each check would also save the first new dependency in the browser when branch checks are off. But one command that adds a dependency to four tasks would take 12.6 seconds instead of 5.9 with 400 branches.
- `TaskIdentityIndex.afterSave` is now `withBranchCopies`, because `resolveHolder` uses it before a save too.

**With branch checks on,** the checks for an assignment and a new dependency are the same as before. Changing references or removing dependencies now respects `activeBranchDays`, as a change of the priority already did. The terminal editor reads the other branches once for a new dependency, not twice.

**Limits**

- Adding a dependency, moving a task with dependencies to drafts or back and replacing a decision still read everything on the other local branches.
- An assignment compares the file lists of all local branches, so its time still grows a little with their number.
- Shortening a dependency list with another spelling of an ID still reads all branches, for example `--dep 3` or `--dep task-3` instead of `--dep TASK-3`. The result is correct, only slow.
- An assignment also reads the files that this checkout does not have, for example new tasks on other branches and old versions of tasks that were finished here since. With 1,400 tasks finished after 40 old branches started, it takes about as long as before.
- When an assignment stops as ambiguous, the message names `backlog doctor`. With branch checks off, that command looks only at this checkout and finds nothing. The old code did the same.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
With branch checks off, changing references or removing a dependency now reads only this checkout. With 400 other branches this takes 0.03 seconds instead of 3.3. Assigning a task reads only the files on other local branches and worktrees that can be copies of that task, which takes 0.25 seconds instead of 3.3. Different text on another branch no longer refuses an edit or changes its result.

Backlog still finds a task that someone holds elsewhere and a dependency cycle that goes through another branch. If a held file elsewhere can be a copy of the task, but nothing proves it, the assignment stops and names the files.

The browser now saves the first new dependency after its start. Before, another read emptied the cache of the running check, and the edit was refused. Another read can also no longer make such a check look at remote branches.

`CLI-INSTRUCTIONS.md` now lists what still reads other local branches when the setting is off, and the README links to it.

Types, Biome, Code Hygiene for the changed lines and the related tests pass. The full test run is left to CI.
<!-- SECTION:FINAL_SUMMARY:END -->
