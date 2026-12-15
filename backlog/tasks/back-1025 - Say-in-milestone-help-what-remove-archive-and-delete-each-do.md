---
id: BACK-1025
title: Say in milestone help what remove, archive and delete each do
status: Done
assignee:
  - '@claude'
created_date: '2026-12-15T21:52:41Z'
updated_date: '2026-12-15T23:55:14Z'
field_updated_at:
  status: '2026-12-15T23:55:14.027Z'
  assignee: '2026-12-15T23:46:29.404Z'
  content: '2026-12-15T23:55:14.027Z'
labels: []
dependencies: []
references:
  - src/cli.ts
  - CLI-INSTRUCTIONS.md
modified_files:
  - src/cli.ts
  - CLI-INSTRUCTIONS.md
  - src/test/cli-milestone-management.test.ts
type: docs
ordinal: 604000
workflow_history:
  - at: '2026-12-15T21:52:42Z'
    status: To Do
  - at: '2026-12-15T23:46:29Z'
    from: To Do
    status: In Progress
  - at: '2026-12-15T23:48:56Z'
    checked: {ac: [1, 2, 3, 4, 5], dod: [1, 2]}
  - at: '2026-12-15T23:55:14Z'
    from: In Progress
    status: Done
    checked: {dod: [3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Milestones have three commands that sound alike. `backlog milestone remove` is described as "remove a milestone file", but it moves the file to the archive and clears, keeps or reassigns the milestone on its tasks. `milestone archive` moves the file and leaves the tasks alone. `milestone delete` is the only one that deletes, and only for an archived milestone. 2.0 adds `milestone list --archived`, `restore` and `delete`, so a removed milestone now visibly sits in the archive and the old wording misleads.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 `backlog milestone --help` lets a reader tell remove, archive and delete apart from their one-line descriptions.
- [x] #2 `backlog milestone remove --help` says that the milestone file moves to the archive and can be restored or deleted from there.
- [x] #3 `backlog milestone archive --help` says that tasks keep their milestone.
- [x] #4 The milestone table in CLI-INSTRUCTIONS.md describes the three commands the same way.
- [x] #5 No command changes what it does or prints when it runs.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Verify today's behaviour of milestone remove, archive, restore and delete in a scratch project with the source CLI (tasks, drafts, output, undo).
2. src/cli.ts: rewrite the one-line descriptions of remove and archive so they say both archive the file and only remove changes tasks; add help notes: one shared note on where the archived milestone goes (restore or delete from there), one remove note on which tasks change and that restore does not undo it, two delete notes (archived only and permanent; what happens to tasks, as its own note so BACK-1060 can replace it).
3. CLI-INSTRUCTIONS.md: relabel the milestone table rows and replace the remove paragraph with one short line per command, delete's task clause as its own sentence.
4. Extend the existing milestone help test only for the contract (remove help names restore and delete).
5. Checks: types, biome, focused and full tests; codehygiene; commit.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Verified with the source CLI in a scratch project (milestones Release A, Release B, Beta; a board task, a completed task and a draft on each):
- remove "Release A": prints `Removed milestone "Release A" (m-0).` and `Cleared milestone for 1 local task: TASK-1`; the file moves to archive/milestones and shows in `milestone list --archived`; only the board task changes, the completed task and the draft keep m-0. `milestone restore` brings the file back but TASK-1 stays without a milestone.
- archive Beta: prints `Archived milestone "Beta" (m-2).`; every task and draft keeps m-2; `task list -m Beta` still lists the board task.
- delete Beta while active: refused with `... is active; archive it before deleting.` After archive: prints `Deleted archived milestone "Beta" (m-2).`, the file is gone, `milestone restore Beta` says `Archived milestone not found`, tasks and drafts keep m-2 (BACK-1060 changes this).

Help: remove and archive one-liners now say both archive the milestone and only remove changes tasks; one shared note (MILESTONE_ARCHIVE_NOTE) says where the file goes and names restore and delete; remove notes that only board tasks change and restore does not undo that; delete keeps its one-liner and gets two notes, the second ("Tasks and drafts that name the milestone keep that value.") is the one clause BACK-1060 replaces. CLI-INSTRUCTIONS.md table labels and one line per command match. Only help text changed in src/cli.ts, no action code. Also verified in the scratch project that an archived (parked) task keeps its milestone when remove reassigns board tasks.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Milestone help and the public CLI reference now tell remove, archive and delete apart. `milestone --help` one-liners: remove "archive a milestone and clear it from board tasks by default", archive "archive a milestone; its tasks keep it", delete unchanged ("permanently delete an archived milestone"). remove and archive share a note that the file moves to the archive where restore brings it back and delete deletes it permanently; remove adds that only board tasks change and restore does not undo that; delete says it works only on archived milestones, cannot be restored, and (as its own note, for BACK-1060 to replace) that tasks and drafts keep the value. CLI-INSTRUCTIONS.md milestone table and one line per command say the same. Only help text changed; no command behaviour or output.

Verification: behaviour checked with the source CLI in a scratch project before writing; `bun test src/test/cli-milestone-management.test.ts` 12 pass (new help assertion failed against origin/main src/cli.ts); `bun run check:types` and `bun run check .` clean; `bun run test` 1913 pass, 3 known environment-only failures in scripts/update-nix.test.cjs. records.md left for BACK-1060.
<!-- SECTION:FINAL_SUMMARY:END -->
