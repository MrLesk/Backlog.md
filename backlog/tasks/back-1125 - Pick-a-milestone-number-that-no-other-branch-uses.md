---
id: BACK-1125
title: Pick a milestone number that no other branch uses
status: Done
assignee:
  - '@claude'
created_date: '2026-12-24T18:45:31Z'
updated_date: '2026-12-24T18:50:52Z'
field_updated_at:
  content: '2026-12-24T18:50:52.918Z'
  status: '2026-12-24T18:50:52.918Z'
labels: []
dependencies: []
references:
  - src/core/record-ids.ts
  - src/core/milestones.ts
modified_files:
  - src/core/backlog.ts
  - src/core/milestones.ts
  - src/core/record-ids.ts
  - src/file-system/operations.ts
  - src/test/atomic-task-create.test.ts
  - src/test/cli-json-output.test.ts
  - src/test/cli-milestone-management.test.ts
  - src/test/cli-task-list.test.ts
  - src/test/config-commands.test.ts
  - src/test/core-move-tasks-to-status.test.ts
  - src/test/id-generation.test.ts
  - src/test/tui-app-shell.test.ts
  - src/test/workspace-list.test.ts
  - src/test/worktree-task-id-allocation.test.ts
  - src/types/index.ts
  - src/utils/prefix-config.ts
type: bug
ordinal: 689000
workflow_history:
  - at: '2026-12-24T18:45:32Z'
    status: In Progress
  - at: '2026-12-24T18:50:52Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3, 4], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Two branches of one project can give two different milestones the same ID. Branch one adds "Release 1.0" and gets m-0. Branch two adds "Redesign" and gets m-0 as well. After a merge both files are there, but milestone list shows only one of them and counts the tasks of both for it, and nothing reports the problem. A new milestone looks only at the files of the current checkout when it picks its number. Tasks, documents and decisions also look at the other branches and worktrees.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 A new milestone gets a number that no other branch or worktree uses, by the same rules and settings as tasks, documents and decisions
- [x] #2 Milestone numbers stay incremental: the first milestone is m-0, IDs are lower case without zero padding, and archived milestones keep their numbers
- [x] #3 The CLI, the terminal UI and the browser get the number from one place in core, and no other code picks a milestone number
- [x] #4 A test covers two branches that each add a milestone, and it fails without the fix
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Add a regression test to src/test/cli-milestone-management.test.ts: two branches each add a milestone, and the IDs must differ. Run it before the fix.
2. Make Milestone a record type that the shared allocator knows (EntityType, prefix m, folders milestones and archive/milestones). A damaged milestone file keeps the number in its name, as a task file does.
3. Let generateNextId start at another first number, because milestones start at m-0.
4. Add Core.createMilestone. It prepares the allocation before the create lock and picks the ID and writes the file inside it, as documents and decisions do. addMilestone calls it.
5. Reduce the file system method to writing the file for a given ID and remove its own number picking. Move the test callers to core.createMilestone.
6. Try a compiled build in scratch projects, then run types, Biome, the affected tests and the full suite.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Milestone is now a record type of the shared allocator in src/core/record-ids.ts. Core.createMilestone prepares the allocation before the create lock and picks the ID and writes the file inside it, as documents and decisions do. The file system method only writes a file for a given ID (createMilestoneFile), so its own number picking is gone and tests create milestones through core.
A damaged milestone file keeps the number in its name, as before.
With remote checks on, adding a milestone now fetches origin first. If origin cannot be reached, it stops with the same message as task create.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
A new milestone now gets the next number after every milestone in the current checkout, on the other branches and in the linked worktrees. It uses the shared allocator, so the settings for branch checks, remotes and Git apply as they do for tasks, documents and decisions.

Evidence: the new test with two branches gave m-0 twice before the fix and passes now. Further tests cover an uncommitted milestone in another worktree, a damaged file and a project with zero-padded IDs. With a compiled build, the reported steps gave m-0 and m-1, and both milestones were listed with their own tasks after the merge. The same build was tried in a plain folder, in two clones and with an origin that cannot be reached. Types, Biome and the full suite pass.

Limits: projects that already have two milestones with one ID are not repaired. A milestone in a clone that was not pushed cannot be seen. When origin cannot be reached, adding a milestone stops, as creating a task does.
<!-- SECTION:FINAL_SUMMARY:END -->
