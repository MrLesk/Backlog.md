---
id: BACK-1059
title: Clean archived drafts when a task is deleted
status: Done
assignee:
  - '@claude'
created_date: '2026-12-15T22:38:29Z'
updated_date: '2026-12-16T00:42:24Z'
field_updated_at:
  status: '2026-12-15T23:21:37.284Z'
  assignee: '2026-12-15T23:05:29.467Z'
  content: '2026-12-16T00:42:24.108Z'
labels: []
dependencies: []
references:
  - src/core/backlog.ts
  - src/utils/task-links.ts
modified_files:
  - src/test/cli-task-delete.test.ts
  - src/file-system/operations.ts
  - src/core/backlog.ts
  - src/utils/dependency-graph.ts
  - src/cli.ts
  - src/server/project.ts
  - src/web/lib/api.ts
  - src/web/hooks/useDependencyCleanupNotice.tsx
  - src/web/components/TaskDetails.tsx
  - src/test/web-task-details-demote.test.tsx
  - src/test/web-draft-editing.test.tsx
  - src/ui/task-viewer-with-search.ts
  - src/guidelines/cli-instructions/records.md
type: bug
ordinal: 638000
workflow_history:
  - at: '2026-12-15T22:38:31Z'
    status: To Do
  - at: '2026-12-15T23:05:29Z'
    from: To Do
    status: In Progress
  - at: '2026-12-15T23:21:35Z'
    checked: {ac: [1, 2, 3, 4], dod: [1, 2, 3]}
  - at: '2026-12-15T23:21:37Z'
    from: In Progress
    status: Done
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Deleting a task removes it from the dependencies and references of other tasks and drafts and says which records it changed. The shared step reads only active drafts, so an archived draft keeps the deleted ID; when the ID is reused, a restored draft depends on an unrelated task. The guard that refuses to delete a task that still has subtasks also skips archived drafts, so a task can be deleted while an archived draft names it as parent. Task delete help and the shipped records guide already promise that archived records are cleaned. The milestone, draft, document and decision cleanups build on this step.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 After task delete, no archived draft keeps a dependency or reference to the deleted task, and the command names the archived drafts it changed.
- [x] #2 Task delete is refused while an archived draft names the task as its parent, as it is for active subtasks.
- [x] #3 Archived drafts are changed in place and stay archived.
- [x] #4 With auto_commit on, the deletion and the changed archived drafts are one commit.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Reproduce with regression tests in src/test/cli-task-delete.test.ts: an archived draft keeps its dependency and reference after task delete; delete succeeds while an archived draft names the task as parent; auto-commit leaves the archived draft out of the delete commit.
2. One draft reader: Core.listActiveAndArchivedDrafts feeds both the vacated-ID step and the subtask guard of task delete.
3. The step changes a record only when it can tell which record it is: its own ID names exactly one file of its kind across the folders the step reads (tasks: board, completed, archive; drafts: active and archived, through FileSystem.listDraftFilesClaiming), and a draft's stored ID names its own file. Every other linking record keeps its link and is named as not cleaned with its reason; the delete or demote still goes ahead and takes no second lock.
4. One write path: FileSystem.saveDraft writes a draft it read back into its own folder, so archived drafts change in place and stay archived.
5. One report: VacatedIdCleanupReport (cleanedTaskIds, notCleaned with a reason per record) travels from core through the CLI, the server and the browser; formatDependencyCleanupMessage words the "Removed references" and "Not cleaned" lines for every surface.
6. Core.archiveDraft holds the create lock, like task archive, draft restore and draft delete, so no draft is between the two folders during the scan.
7. Checks: check:types, check ., focused tests, full suite, codehygiene; rebase onto origin/main and rerun.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Reproduction: the first three regression tests failed before the fix (archived draft not cleaned or named; delete not refused for an archived draft subtask; archived draft missing from the delete commit). After review, the tests in "when the ID of a record that depends on the task does not name exactly its own file" failed on the earlier versions: two archived DRAFT-7 files were skipped silently; an active and an archived DRAFT-2 made the delete fail on the draft lock ("DRAFT-2 is being modified by another process"); two TASK-2 files were both changed; a draft stored as DRAFT-9 in draft-7 - Idea.md was skipped silently. "cleans a draft archived between its first scan and its locks" failed with "DRAFT-1 was moved or removed by another process" before the retry covered draft paths.

Choices:
- Core.listActiveAndArchivedDrafts is the one draft reader for the cleanup and the subtask guard.
- FileSystem.saveDraft writes a draft it read back into its own folder, as saveTask does for completed and archived tasks; a draft without filePath is created in backlog/drafts. No caller saved an archived draft before.
- Identity rule (coordinator decision, confirmed for tasks): the step changes a record only when its ID names exactly one file of its kind across the folders it reads, and a draft's stored ID names its own file. Drafts count file names in both folders with the matching rules draft commands use (FileSystem.listDraftFilesClaiming, which resolveDraftFilePath now builds on). Tasks count the board, completed and archived tasks whose stored ID matches. Task edit also refuses a task ID that two files claim. Draft edit reads only the active drafts, so it changes an active draft even when an archived draft claims the same ID; the cleanup is stricter there, because cleaning only one of the two would let a restore bring back the stale link. A task is found by its stored ID and written in place, as task edit does, so its file name does not matter (checked: task edit and the cleanup both handle a task stored as TASK-2 in task-7 - Dependent.md).
- Every linking record the step leaves unchanged is returned in notCleaned with its reason and printed in one line, for example "Not cleaned: DRAFT-7 (2 files claim this ID)" or "Not cleaned: draft-7 - Idea.md (its ID does not match its file name)". A record with a mismatched ID is named by its file because its ID is the problem. The delete never takes a second lock and is never refused for this.
- Behaviour change for tasks, confirmed by the coordinator: before, every file of a task ID that several files claim was changed under one lock; now such tasks are named as not cleaned, the same rule as drafts and as task edit.
- NotCleanedRecord and VacatedIdCleanupReport live in src/utils/dependency-graph.ts next to the formatter, so core, CLI, server, browser and terminal UI share one shape and one wording. The browser toast shows multi-line messages; the terminal UI demote notice joins the lines with " | ", so the footer wraps them.
- Core.archiveDraft now holds the create lock, closing the window where a draft moved between the two folder reads. A draft or task path that disappears between the first unlocked scan and its lock makes the step rescan and go ahead, instead of failing.
- The commit and its failure handling needed no change: changed archived draft paths join written.filePaths, and a failed commit reports deleteState.
- Demote uses the same step and gets the same rule and report. Task delete help and the records guide name the not-cleaned case.

Verification of the terminal UI demote: no automated terminal demote test exists, and CI runs only two listed pty files. A scratch expect run (120 columns, board TASK-1, an active and an archived DRAFT-7 that depend on it) showed "Demoted TASK-1 to Drafts." alone before the change and "Demoted TASK-1 to Drafts. | Removed references to TASK-1 from TASK-2 | Not cleaned: DRAFT-7 (2 files claim this ID)" after it. No permanent pty test was added, because BACK-1063 rewrites that path.

Remaining limit: a file that cannot be parsed is not read by the scan, so a link inside it cannot be seen or reported.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Task delete and demote now clean archived drafts as well as active ones, name them in the output, and keep them archived. Task delete is refused while an archived draft names the task as its parent. No link to the vacated ID stays behind silently: a record the cleanup cannot identify keeps its link and is named with the reason, for example "Not cleaned: DRAFT-7 (2 files claim this ID)" or "Not cleaned: draft-7 - Idea.md (its ID does not match its file name)", and the delete still goes ahead. The CLI, the browser and the terminal UI demote notice show the same words, and task delete help and the records guide describe the case.

Core.listActiveAndArchivedDrafts is the one draft reader for the cleanup and the subtask guard. The step changes a task or draft only when its ID names exactly one file of its kind across the folders it reads and, for a draft, its stored ID names its own file. A task or draft path that moves between the first scan and its lock is scanned again instead of failing the delete. FileSystem.saveDraft writes a read draft back into its own folder. VacatedIdCleanupReport carries cleanedTaskIds and notCleaned through every surface, with one formatter. Core.archiveDraft holds the create lock like the other draft moves.

Evidence: src/test/cli-task-delete.test.ts "removes the links an archived draft holds to the deleted task and leaves the draft archived" (AC1, AC3), "is refused while the draft is archived" (AC2), "commits an archived draft it cleaned where it is in the archive" (AC4, AC3), the four tests under "when the ID of a record that depends on the task does not name exactly its own file", and "cleans a draft archived between its first scan and its locks". All failed before their fix. The terminal UI demote notice was checked in a scratch pty run before and after. check:types, check ., the focused tests and the full suite pass, apart from the three known update-nix failures from local Node v24.

Behaviour change, confirmed: tasks whose ID several files claim were cleaned before and are now named as not cleaned, the same rule as drafts and task edit.
<!-- SECTION:FINAL_SUMMARY:END -->
