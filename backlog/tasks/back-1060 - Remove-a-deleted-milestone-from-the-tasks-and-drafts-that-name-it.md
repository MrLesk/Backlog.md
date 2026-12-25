---
id: BACK-1060
title: Remove a deleted milestone from the tasks and drafts that name it
status: Done
assignee:
  - '@claude'
created_date: '2026-12-15T22:38:31Z'
updated_date: '2026-12-16T08:12:10Z'
field_updated_at:
  status: '2026-12-16T01:24:08.639Z'
  assignee: '2026-12-16T01:24:08.639Z'
  content: '2026-12-16T08:12:10.811Z'
labels: []
dependencies:
  - BACK-1059
references:
  - src/core/backlog.ts
  - src/core/milestones.ts
modified_files:
  - CLI-INSTRUCTIONS.md
  - src/cli.ts
  - src/core/backlog.ts
  - src/core/milestone-lifecycle.ts
  - src/core/milestones.ts
  - src/file-system/operations.ts
  - src/guidelines/cli-instructions/records.md
  - src/server/project.ts
  - src/test/cli-milestone-management.test.ts
  - src/ui/task-viewer-with-search.ts
  - src/utils/dependency-graph.ts
  - src/utils/task-links.ts
  - src/web/components/MilestonesPage.tsx
  - src/web/hooks/useDependencyCleanupNotice.tsx
  - src/web/lib/api.ts
type: bug
ordinal: 639000
workflow_history:
  - at: '2026-12-15T22:38:34Z'
    status: To Do
  - at: '2026-12-16T01:24:08Z'
    from: To Do
    status: Done
    checked: {ac: [1], dod: [1]}
  - at: '2026-12-16T01:24:24Z'
    checked: {ac: [2, 3, 4, 5], dod: [2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Deleting an archived milestone frees its ID while tasks and drafts still name it. The next milestone created gets the same ID, and those tasks silently join it: in a test project, a new milestone "Delta" took m-1 and listed a task that had belonged to the deleted "Beta". People reviewing a milestone then see work that was never planned for it. A delete should leave no task or draft pointing at a milestone that no longer exists, and say which ones it changed. The maintainer asked on 2026-12-15 that deletes clean up such references automatically.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 After backlog milestone delete, no task on the board, no completed or archived task and no draft, active or archived, still names the deleted milestone, by ID or by title.
- [x] #2 The command prints the tasks and drafts it changed in the same form as backlog task delete, and the terminal UI and the browser report the same records.
- [x] #3 A milestone created afterwards in this checkout that receives the same ID has no tasks.
- [x] #4 With auto_commit on, the deletion and the changed tasks and drafts are one commit.
- [x] #5 Milestone delete help and the shipped records guide say that delete removes the milestone from the tasks and drafts that name it.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Generalize the vacated-ID step from BACK-1059 with a VacatedRecord union (task or milestone). The identity rule, locks, retries and report stay one implementation; only how a record loses its link differs.
2. Add withoutMilestone next to resolveMilestoneId, so a stored ID, numeric alias or unique title of the deleted milestone matches, and a title an active same-named milestone takes does not.
3. Rewrite Core.deleteArchivedMilestone on the step: clean, unlink, then commit the milestone file and every changed task and draft together; after the unlink, failures follow task delete's deleteState pattern through one shared helper.
4. Move the cleanup report and formatter to src/utils/task-links.ts and rename the formatter to formatVacatedIdCleanupMessage, so task and milestone deletes print the same lines.
5. Show the lines in the CLI, the terminal UI notice and the browser toast; update help, the records guide and CLI-INSTRUCTIONS.md.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
- Milestones are project-local: a task milestone value resolves against its own project, the workspace root holds only documents and decisions, only docs and decisions move between projects, and project:: refs parse only for doc and decision. So milestone delete needs no cross-project cleanup.
- Matching uses resolveMilestoneId, the rule task views use: active milestones win, ambiguous titles stay unresolved. A stored title that now names a same-named active milestone, or another archived one, still names a milestone that exists, so it is left as it is.
- A task or draft loses the deleted milestone only when its value names that milestone now and names no milestone once the deleted file is gone (deletedMilestoneRemover in src/core/milestone-lifecycle.ts). When a merge leaves a second file with the same ID (IDs ignore branches), a task naming that ID, or that file's title, still names a milestone and keeps it; a task naming the deleted milestone's own unique title loses it.
- Milestone restore now holds the allocator lock, so it cannot run between the cleanup and the unlink of a delete.
- The old fs.deleteArchivedMilestone (find and unlink, errors swallowed as not found) is replaced by fs.findArchivedMilestone; core does the unlink. A missing archive folder still reads as not found; other read errors now surface.
- The step a failed delete was at is a typed DeletionFailureStep, so the error class (ChangeNotCommittedError for the commit, DeletionAppliedError otherwise) cannot drift from a reworded message.
- The TUI footer breaks rows at line breaks as well as at " | " (formatFooterContent), so the delete notice passes the message as it is, as the other milestone notices do.
- Verified the terminal UI with a pseudo-terminal run (notice on two rows: Deleted archived milestone "Beta" (m-0). / Removed references to m-0 from TASK-1, TASK-2) and the browser on a scratch server (toast on two lines, response carries cleanedTaskIds and notCleaned).
- Follow-ups, not in scope: the records guide promises branch and worktree safety on ID release that milestones lack; milestone rename and archive do not take the allocator lock.

Reproduced deleting the wrong archived milestone when two files share an ID. The locked delete now checks the selected file, its ID and title. The new CLI regression test failed before and passed after the change. Types, Biome and 237 integrated tests passed.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Deleting an archived milestone now removes it from every task and draft that names it, on the board, completed, archived and in both draft folders, by ID or title, using the vacated-ID step from BACK-1059. The CLI, terminal UI and browser print the changed records in the same words as task delete, a new milestone that gets the same ID starts empty, and with auto_commit the deletion and changed files are one commit. Help, the records guide and CLI-INSTRUCTIONS.md say so.
<!-- SECTION:FINAL_SUMMARY:END -->
