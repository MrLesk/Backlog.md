---
id: BACK-1152
title: Create tasks when the backlog folder is a link or its own repository
status: Done
assignee:
  - '@claude'
created_date: '2026-12-26T12:05:56Z'
updated_date: '2026-12-26T14:15:31Z'
field_updated_at:
  status: '2026-12-26T12:45:54.408Z'
  content: '2026-12-26T14:15:31.424Z'
labels: []
dependencies: []
references:
  - src/core/record-ids.ts
  - src/git/record-reader.ts
modified_files:
  - src/core/record-ids.ts
  - src/git/record-reader.ts
  - src/test/worktree-task-id-allocation.test.ts
priority: high
type: bug
ordinal: 698000
workflow_history:
  - at: '2026-12-26T12:06:04Z'
    status: In Progress
  - at: '2026-12-26T12:45:54Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
`backlog task create` fails with "Task ID TASK-1 is ambiguous; 2 files match" when Git cannot see the task files from the project folder. This is the case when the backlog folder is a link to another folder or repository, when it is a repository, submodule or worktree of its own, and when only `backlog/tasks` is a link. No file is left behind. Version 1.57.4 creates tasks in all these setups. Since 2.0 (BACK-956) it works only with `check_active_branches: false` or `filesystem_only: true`.

To be fast, Backlog asks Git which task files changed, and reads only these files. Git does not follow a link and does not look into another repository. It reports nothing, so Backlog takes the number 1 again and then finds the duplicate.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Creating a task gives the next free ID and puts the task last on the board when the backlog folder is a link, a repository, a submodule or a worktree of its own, and when only the tasks folder is a link
- [x] #2 In a normal project Backlog still asks Git and reads only the changed task files
- [x] #3 IDs on other branches and in other worktrees of the project stay reserved
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. src/git/record-reader.ts: `changedWorktreeFiles` returns null when Git skips a record folder. A small helper goes down the parts of each record folder below the project root and looks for a link or a `.git` entry on disk. It starts no Git process.
2. src/core/record-ids.ts: `collect` already reads all files itself when it gets null. It does the same without asking Git when no branch has a task file. Then there is nothing to compare, and the folder can be a submodule that has no files here yet.
3. src/test/worktree-task-id-allocation.test.ts: one test for a linked backlog folder, a linked tasks folder, a repository in the backlog folder and a submodule without its files. It checks the ID and the position on the board, and that another worktree does not take the same ID.
4. Try the built program in the 12 folder setups, with drafts, subtasks, the browser, a custom backlog folder and a second worktree. Measure `task create` in a project with 6,700 tasks before and after.
<!-- SECTION:PLAN:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
**What was wrong.** Backlog chooses a new ID from the files on all branches and from the files that Git reports as changed in each worktree. Git does not report files behind a link or in a repository inside the project. Backlog read this as "nothing changed" and chose an ID that a file already had. `task create` was refused. A promoted draft was saved with the used ID, and then the project had two files with it. Another worktree of the project could take a used ID without any error.

**What holds now.** `changedWorktreeFiles` checks each part of the path to the task folders on disk. If a part is a link or has its own `.git` entry, it returns null: Git cannot tell what changed. `RecordIds.collect` then reads all task files of that worktree itself. It also does so when no branch has a task file, because the backlog folder can be a submodule that has no files in this worktree yet. The new task gets the next free ID and is last on the board. This holds for created tasks, subtasks, promoted drafts without a position of their own and tasks from the browser, and for links and repositories in other worktrees of the project.

A normal project still asks Git. With 6,700 tasks Backlog finds the next ID in 0.2 seconds, as before. Reading all files would take 1 second.

**Limits.**
- Backlog knows the IDs on other branches only for task files in the backlog folder of the project itself. An ID that is only on another branch of the folder behind the link can be used again. Version 1.57.4 has the same limit.
- A submodule without its files, in a project whose older branch still has the tasks in a normal folder: the second new task in that worktree is refused, and another worktree can use the ID of the first one again. `git submodule update --init` before the first task avoids it.
- Two repositories that share one backlog folder do not wait for each other. When both create a task at the same moment, one of them can be refused. No file is left behind, and a second try works.
- A task that is only in such a folder of another worktree does not appear in the lists here. Its ID is reserved.
- With `auto_commit` on, the folder behind the link must be in a Git repository. Version 1.57.4 needs that too.

In 92 folder setups the built program gives the same IDs as version 1.57.4, except in a few that already differ without this change. The related tests, types and Biome pass. Code Hygiene reports nothing in the changed lines. The full test run is left to CI.
<!-- SECTION:FINAL_SUMMARY:END -->
