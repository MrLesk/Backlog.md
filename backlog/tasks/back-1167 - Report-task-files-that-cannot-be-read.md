---
id: BACK-1167
title: Report task files that cannot be read
status: Done
assignee:
  - '@claude'
created_date: '2026-12-27T13:05:43Z'
updated_date: '2026-12-27T13:42:37Z'
field_updated_at:
  content: '2026-12-27T13:42:37.154Z'
  status: '2026-12-27T13:42:37.154Z'
labels: []
dependencies: []
references:
  - https://github.com/MrLesk/Backlog.md/issues/1448
  - src/file-system/operations.ts
  - src/core/duplicate-task-repair.ts
modified_files:
  - CLI-INSTRUCTIONS.md
  - src/cli.ts
  - src/commands/subproject-read.ts
  - src/core/backlog.ts
  - src/core/duplicate-task-repair.ts
  - src/core/superproject-queries.ts
  - src/file-system/operations.ts
  - src/server/project.ts
  - src/test/atomic-task-create.test.ts
  - src/test/cli-doctor.test.ts
  - src/test/cli-task-view-edit.test.ts
  - src/test/filesystem-task-cache.test.ts
  - src/test/promote-task-answer.test.ts
  - src/test/server-tasks-spa-fallback.test.ts
  - src/test/statistics-tui-model.test.ts
  - src/test/workspace-list.test.ts
  - src/ui/statistics-tui-model.ts
  - src/utils/duplicate-detection.ts
  - src/utils/task-path.ts
priority: high
type: bug
ordinal: 703000
workflow_history:
  - at: '2026-12-27T13:05:47Z'
    status: In Progress
  - at: '2026-12-27T13:42:37Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3, 4, 5, 6], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
A task whose header is not valid YAML disappears without a word. `task list` and `search` leave it out, `task view` and `task edit` say "not found", and `doctor` says that everything is fine. A person or an agent can believe that the task was deleted. Issue 1448 reports it for a hand edit (`title: Second: with a colon`). A Git merge conflict in the header does the same: two branches change the status of one task, and after the merge the task is gone from the list.

Lists skip a damaged file on purpose, so that one bad file does not hide the others (BACK-696). This stays. What is missing is the message. Documents, decisions and drafts already have it in `doctor`; tasks do not.

`doctor --fix` also chooses new IDs without knowing the skipped files. With a damaged TASK-3 it gave the ID TASK-3 to another task and reported success. For documents and decisions an unreadable file already blocks the repair.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 `backlog doctor` lists each task file that cannot be read, on the board, completed or archived, with the reason, and exits 1
- [x] #2 `backlog doctor --fix` changes no task file while a task file cannot be read, and says which file blocks the repair
- [x] #3 `task list` and `search` show the readable tasks and exit 0, and a warning on stderr names each unreadable task file and `backlog doctor`; JSON on stdout is unchanged
- [x] #4 At a workspace root the same warning names the project and a `doctor` command that works from the root
- [x] #5 `task view` and `task edit` with the ID of an unreadable task file say that the file cannot be read and name `backlog doctor`, instead of "not found", and change nothing
- [x] #6 A project without unreadable task files prints the same output as before, and the check adds no second read of its task files
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. `src/file-system/operations.ts`: add one function that finds the skipped files. It lists the file names in the three task folders and compares them with the file paths of the tasks that are already loaded. Only a file that is missing there is read again, to confirm the fault and get the reason. A healthy project costs three folder listings. A second full read costs 100 to 150 ms with 6,700 tasks, on a list that takes about 600 ms.
2. An error for an unreadable task file with the path, the reason and `backlog doctor`. `readNamedTask` already explains a damaged `dependencies` field to `task view` and `task edit`; it uses the new error for every other fault instead of returning nothing.
3. `src/core/duplicate-task-repair.ts`: an unreadable task file blocks the repair, as it does for documents and decisions, because its ID is not known to the ID step.
4. `src/cli.ts`: `doctor` prints the files with their reasons and exits 1. `task list` and `search` print the warning on stderr and keep exit code 0.
5. `src/commands/subproject-read.ts`: the same warning at a workspace root, after the project tag and with `backlog --project <project> doctor`.
6. Tests in the existing files for doctor, lists, view and edit, and the workspace. Show that they fail with the old source.
7. `CLI-INSTRUCTIONS.md`: describe the behaviour next to the paragraph about duplicate IDs. Run the checks and review the change.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
**What changed.** `FileSystem.findUnreadableTaskFiles()` compares the names in the task folders with the paths of the loaded tasks and reads only the files that are missing there. `doctor`, `task list`, `search`, the exports and the repair plan use it. An explicit lookup (`readNamedTask`) now throws `UnreadableTaskFileError` with the path and the reason for every fault, also for completed and archived files. Before, it did this only for a damaged `dependencies` field.

**Effects beyond the criteria**
- Every command that names the ID gives the reason: also `task archive`, `demote`, `delete`, `restore`, `ask`, `task create -p` and `task list --parent`.
- The browser API answers with the message instead of "not found".
- `decision view`, the terminal editor and the statistics view keep working when a task file is damaged. They relied on the old empty answer.
- At a workspace root, `task view 2` stops when TASK-2 is unreadable in one project and healthy in another, because the ID is not certain. `--project <project>` still works.
- Moving a decision to the workspace stops while its source task file is unreadable, because an unfinished promotion could not be seen.

**Limits**
- The terminal UI and the browser show no warning of their own when they open.
- `draft list`, `doc list` and `decision list` still leave out a damaged file without a warning. `doctor` reports those files. BACK-680 covers drafts.
- `task edit --dep` and `task create --dep` still say "Dependencies not found" for an unreadable task.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
A task file that cannot be read no longer disappears without a message. `task list` and `search` name it on stderr and keep exit code 0. `task view` and `task edit` say why it cannot be read. `backlog doctor` lists every such file with the reason and the line, and exits 1. `backlog doctor --fix` renames no duplicate task while a task file is unreadable, because it could give away the ID of that file.

Checked with a real Git merge conflict, a wrong title, archived and completed files, a file without read permission and a workspace with two projects. The new tests fail with the old source. All tests pass except `scripts/update-nix.test.cjs`, which needs a newer npm on this computer. With 6,700 healthy tasks the output is identical and the speed is the same.
<!-- SECTION:FINAL_SUMMARY:END -->
