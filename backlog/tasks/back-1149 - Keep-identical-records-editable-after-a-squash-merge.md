---
id: BACK-1149
title: Keep identical records editable after a squash merge
status: Done
assignee:
  - '@claude'
created_date: '2026-12-26T01:32:26Z'
updated_date: '2026-12-26T07:23:20Z'
field_updated_at:
  status: '2026-12-26T02:04:33.326Z'
  content: '2026-12-26T07:23:20.755Z'
labels: []
dependencies: []
references:
  - src/core/task-fields.ts
  - src/core/content-reader.ts
modified_files:
  - src/core/task-fields.ts
  - src/core/content-reader.ts
  - src/test/task-field-history.test.ts
  - src/test/shared-branch-task-loader.test.ts
priority: high
type: bug
ordinal: 698000
workflow_history:
  - at: '2026-12-26T01:32:29Z'
    status: In Progress
  - at: '2026-12-26T02:04:33Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3, 4], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
A team creates records on a feature branch and merges the branch with a squash. Both branches then hold exactly the same files. On the feature branch, Backlog still refuses to edit them: "Task TASK-1 has different text here" for a task, "is read-only here" for a document or decision. Only a task that was edited with a command before the merge stays editable.

A record without its own edit time takes the time of its last commit. The squash commit is newer than the commits on the feature branch, so the copy on main looks newer although it is the same. BACK-1116 promised that an identical copy stays editable, but it covers only copies with the same time. Version 2.0.6 has the problem too.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 After a squash merge, an identical task, document and decision can be edited on the feature branch
- [x] #2 This also holds when main gets later commits that do not change the record
- [x] #3 The edit made on the feature branch is then shown as the newest version on both branches
- [x] #4 A record with different and newer text on main is still refused on the feature branch
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Run the reported steps with a build of unchanged main and with 2.0.6 and keep the output.
2. In `resolveTaskFields` (tasks) and `selectVersions` (documents and decisions), show the copy in this checkout when the winning copy has the same value, also when its time is later. Keep the newest time in `fieldUpdatedAt`, so a later task edit here still gets a time after it. An edit of a document or decision gets the time of this computer, so keep the winning copy of these records while its time is in the future.
3. In `resolveTaskFields`, show the newest update time of the copies that supply the displayed values.
4. Extend the tests of BACK-1116: a task, a document and a decision after a squash merge with a later commit time, more commits on main, a squash commit dated in the future, an edit on the feature branch that is the newest version on both branches, a task that main finishes later, and a record with newer text on main that is still refused.
5. Repeat the reported steps and the edge cases with a compiled build in scratch projects.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
**What changed.** When the newest copy of a record has the same value as the copy in this checkout, Backlog shows the copy in this checkout, so it can be edited. The two times no longer have to be equal. The rule is in `resolveTaskFields()` (`src/core/task-fields.ts`) for each field of a task, and in `selectVersions()` (`src/core/content-reader.ts`) for whole documents and decisions. The shown edit time of a task field stays the newest one. The next task edit here gets a time after it and is therefore the newest version on every branch.

**A squash commit dated in the future.** An edit of a document or decision gets the time of this computer. When the clock of another computer is ahead, the squash commit can have a later time. The edit would then be older than the copy on main and stay hidden. So `selectVersions()` keeps showing the copy on main, and the edit is refused with the name of the branch, as before this change. The edit works as soon as the clock here has passed the time of that copy.

**Update time of a task.** The values of one task can come from different copies. When main finishes a task after the squash merge, the feature branch shows the status from main and its own text. `resolveTaskFields()` shows the newest update time of these copies, so the task view and the statistics know when the task was finished. This time is only shown. No save writes it into the file here.

**Line endings.** Git for Windows normally writes other line endings to disk than it stores. Documents and decisions were compared by the bytes on disk, so an identical file still looked different in such a checkout, and the first criterion failed. `ContentReader` now compares an unchanged file by its stored text. Tasks already ignored line endings.

**Proof**, each time with a build of the source before and after the change:
- Reported steps, no file differs between the branches: 5 of 6 edits were refused, also by 2.0.6. Now all 6 are saved.
- The same with Windows line endings (`core.autocrlf true` on a Mac, not a real Windows computer): 3 of 3 edits were refused, now all are saved.
- Browser: 3 of 3 edits were refused, now all are saved. The terminal board refused to move the task, now it moves.
- Squash merge on a server repository, so that only `origin/main` has the new commit: 3 of 3 edits were refused, now all are saved and a second clone shows them.
- Files written by hand without a creation time, a Markdown file without an ID, later commits on main, the same text on a third branch, archived documents and decisions: all were refused, now all can be changed.
- Different and newer text on main: the edits of a task, a document and a decision are still refused with the name of the branch, and no file changes.
- After an edit on the feature branch, both branches and a linked worktree show the edited version.
- Squash commit dated 4 seconds after the clock here: the task edit is saved and shown. The edits of a document and a decision are refused with the name of main, and no file changes. After 5 seconds both are saved and shown on both branches. A browser server that keeps running follows the clock too.
- Main finishes the task after the squash merge: the feature branch shows the update time of main, and `statistics --days 7` counts the task. Before the change this was wrong for a task that is older than the feature branch or was edited there. 11 kinds of saves with commands and 3 in the browser did not write the time of main into a file here.
- A list of 3,000 squash-merged tasks takes 0.28 seconds, before 0.24 (median of 9 runs).

**Limits**
- An edit of a document or decision can stay hidden behind the older text of main when it is also committed in the same second as the squash commit, for example by a script or with auto commit. Git and the update time store whole seconds, so no copy is newer. This happened in 8 of 12 tries. The new text stays in the file, but the next edit is refused with the name of main. An edit in the same second that was committed one second later was always shown (12 of 12).
- When the `updated_date` inside a document or decision is itself in the future, an edit on the branch named in the refusal is saved, but the old text stays displayed. This was so before the change too.
- With Windows line endings, a document or decision is still refused while a linked worktree has the squash merge only staged. After the commit it can be edited.
- An identical task now counts as a task of this checkout. A prerequisite that is finished only on main blocks it, as `CLI-INSTRUCTIONS.md` describes for local tasks.

`CLI-INSTRUCTIONS.md` did not need a change. What it says about copies on several branches is still right.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
A task, document or decision that is identical here and on another branch can be edited here, also when the other copy has a later commit time, for example after a squash merge. When another branch has different and newer text, that text is still shown and an edit here is refused with the name of the branch. An edit of an identical document or decision is refused in the same way while the other copy is dated in the future, because it would stay hidden. When main finishes a task later, the feature branch also shows the update time of main.

Types, Biome and 805 tests in 38 related files pass. Code Hygiene has no findings in the changed lines. The two new tests and the extended line ending test fail with the old source. The full suite was not run on this computer, CI runs it.
<!-- SECTION:FINAL_SUMMARY:END -->
