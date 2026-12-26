---
id: BACK-1144
title: Let the 1.x upgrade continue when two tasks have the same ID
status: Done
assignee:
  - '@claude'
created_date: '2026-12-25T18:43:02Z'
updated_date: '2026-12-25T22:58:46Z'
field_updated_at:
  status: '2026-12-25T21:55:41.788Z'
  assignee: '2026-12-25T19:47:29.343Z'
  content: '2026-12-25T22:58:46.269Z'
labels: []
dependencies: []
references:
  - https://github.com/MrLesk/Backlog.md/issues/1412
  - src/core/upgrade-v1.ts
  - MIGRATING-TO-2.0.md
modified_files:
  - src/core/upgrade-v1.ts
  - src/test/cli-upgrade-v1.test.ts
  - MIGRATING-TO-2.0.md
priority: medium
type: bug
ordinal: 697000
workflow_history:
  - at: '2026-12-25T18:43:07Z'
    status: To Do
  - at: '2026-12-25T19:47:29Z'
    from: To Do
    status: In Progress
  - at: '2026-12-25T21:55:41Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3, 4, 5, 6], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Version 1.x could give the ID of an archived task to a new task, so an old project can contain two records with one ID. The first 2.0 command moves finished tasks from `archive/tasks` to `completed`. When such a task shares its ID with another record, the upgrade stops before it changes anything. From then on every command stops with "Cannot move TASK-1 to completed", also for other tasks, for documents and for the browser. Only `doctor` still works. Issue 1412 reports it.

A project that is already on 2.0 handles the same two files better: only the lists and the commands that name this ID stop.

The stop was built on purpose (BACK-1089), so that the upgrade never replaces a record or mixes two up. This rule stays: a task with an unclear ID is not moved. But one unclear task should not block the whole project.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The upgrade converts the configuration and all other records when a finished archived task shares its ID with another record
- [x] #2 The task with the shared ID stays in archive/tasks, and no record is replaced
- [x] #3 Commands for other IDs, documents and the browser work, and a warning names the ID and backlog doctor
- [x] #4 After the conflict is solved, the next command moves the task to completed and finishes the upgrade
- [x] #5 A finished archived task whose filename and record have different IDs follows the same rules
- [x] #6 The migration guide describes this behavior
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. `src/core/upgrade-v1.ts`: before the changes are planned, find the finished archived tasks that must stay. One rule covers the three old reasons to stop: a task moves to `completed` only when no other file claims its ID or its file name there. A file can claim an ID inside the record and in its name.
2. Plan everything else as before. The 1.x `project` field of a task that stays becomes a label in place, because a write works on the file and not on the ID. A task that stays and has no 1.x field is no change, so the rounds of BACK-1143 still end.
3. Tell the person what to repair with the `pending` text that exists for unreadable documents. The code around it already prints the text as a warning, does not record the completion and stops `init`. The text names the project folder and a `doctor` command that works there. An ID that two records contain is named by its ID, because `doctor` lists the files. For a problem with a file name the text also names the files, because `doctor` does not report it.
4. `src/test/cli-upgrade-v1.test.ts`: change the two tests that expect the stop. They now prove that the rest of the project is upgraded, that a task with an unclear ID stays where it is, that the completion is not recorded, that the warning leads to the repair, and that the next command finishes after it.
5. `MIGRATING-TO-2.0.md`: describe the new behavior in "If the upgrade cannot finish".
6. Compare the real program before and after with small 1.x projects, also while another program moves archived tasks. Check that projects without unclear IDs get the same files and output as before. Run the checks and review the change.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
**What changed.** The upgrade first decides which finished tasks can move from `archive/tasks` to `completed` (`planCompletedMoves()` in `src/core/upgrade-v1.ts`). A task stays when another file has the same ID, when its filename has another ID, or when its filename is taken in `completed`. All other records and the config are upgraded. A 1.x `project` field in a task that stays becomes a label in place, because this write does not depend on the ID. Without that, a category that only this task uses would stay in the config, and Backlog would read it as a workspace project.

**Warning.** As for unreadable documents, the completion is not recorded and `init` stops.
- It names the project folder, because a command at a workspace root can also upgrade one of its projects.
- It names `backlog --project . doctor`. Plain `backlog doctor` asks for a project while the config lists old categories or workspace projects.
- A shared ID is named by its ID, because `doctor` lists the files. For a filename problem the warning also names the files, because `doctor` does not find it.

**Proof.** 14 small 1.x projects and one made with version 1.51.0, each with the program before and after. Before, one unclear task stopped every command. Now all other records and the config are upgraded, no record is lost or replaced, and the command after the repair finishes the upgrade. In 55 runs another program moved archived tasks during the first command: all finished without a warning. Projects without unclear IDs get the same files and output as before. The command from each warning was run in the folder that the warning names, also with `init` as the first command and at a workspace root: it shows the problem every time. The browser opens a project with a shared ID, shows the duplicate and offers the repair.

**Limits**
- While two tasks share an ID, `task list`, `search` and `board export` still end with an error (issue 1146).
- A finished archived task without any ID still stops every command.
- Old agent instructions in `AGENTS.md` and `init` wait for the repair, as before for unreadable documents.
- After `backlog --project . doctor`, doctor still suggests `backlog doctor --fix` without `--project .`, as before. Where Backlog refuses that, its answer names the option.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
One finished archived task with an unclear ID no longer blocks a 1.x project. The first 2.0 command upgrades all other records and the config, leaves this task in `archive/tasks` and shows one warning. After the repair, the next command moves the task and finishes the upgrade. No record is replaced.

Types, Biome, Code Hygiene and the 24 upgrade tests pass. The two changed tests fail with the old source. A full run before the last changes to the warning had 2,199 passing tests and 6 failures: five stopped at the 10-second limit on a busy Mac and pass alone, and `scripts/update-nix.test.cjs` needs npm 12.2.0. CI runs all tests.
<!-- SECTION:FINAL_SUMMARY:END -->
