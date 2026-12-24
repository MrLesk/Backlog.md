---
id: BACK-1127
title: Share a milestone across the projects of a workspace
status: Done
assignee:
  - '@claude'
created_date: '2026-12-24T19:16:56Z'
updated_date: '2026-12-24T20:15:19Z'
field_updated_at:
  status: '2026-12-24T19:44:51.283Z'
  content: '2026-12-24T20:15:19.249Z'
labels: []
dependencies: []
references:
  - https://github.com/MrLesk/Backlog.md/issues/1376
modified_files:
  - src/types/index.ts
  - src/markdown/parser.ts
  - src/file-system/operations.ts
  - src/core/milestone-lifecycle.ts
  - src/core/milestone-links.ts
  - src/core/milestone-progress.ts
  - src/core/milestones.ts
  - src/core/backlog.ts
  - src/core/workspace.ts
  - src/core/superproject-queries.ts
  - src/commands/milestone-list.ts
  - src/formatters/json-output.ts
  - src/formatters/list-row-plain-text.ts
  - src/cli.ts
  - src/guidelines/cli-instructions/workspace.md
  - src/guidelines/human-instructions/authoring.md
  - CLI-INSTRUCTIONS.md
  - src/test/workspace-milestones.test.ts
  - src/test/workspace-list.test.ts
  - groma/systems/backlog-md/containers/backlog-cli/components/milestones.md
type: feature
ordinal: 690000
workflow_history:
  - at: '2026-12-24T19:16:58Z'
    status: In Progress
  - at: '2026-12-24T19:44:51Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
A release often needs work in several projects of a workspace. A milestone belongs to one project, so nothing shows the progress of the whole release. Teams have to add up the numbers of each project themselves.

A project knows nothing about workspaces, and a task always uses a milestone of its own project. So the shared milestone lives at the workspace root and points down to milestones of the projects. Nothing in a project points to the workspace.

This task covers the command line and the shared core. The browser, the terminal UI, statistics, the board and the milestone filters follow later and reuse the core code.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 At the workspace root, commands that change a milestone work on the milestones of the workspace itself, and `milestone list` reads every project; `--project` still selects one project, and in a single project the output of `milestone list` does not change
- [x] #2 `milestone link` and `milestone add --link` link the active milestone with the same title in each named project, or create it there with the same title and due date; everything that can be refused is checked before anything is written
- [x] #3 The links are stored only in the file of the workspace milestone, as `project_milestones` entries like `web::m-1`, and survive rename, archive and restore
- [x] #4 `milestone unlink` removes the link and changes nothing in the project, also when the project or its milestone can no longer be read
- [x] #5 The progress of a workspace milestone is its own tasks plus the tasks of its linked milestones, through nested workspaces, with each milestone counted once, and `milestone list` shows the same number for it everywhere
- [x] #6 `milestone list` shows linked milestones below the workspace milestone and not a second time, marks archived ones, and shows a link that cannot be followed with the reason; JSON carries the same information
- [x] #7 Renaming or re-dating a workspace milestone also changes the linked milestones that still have the old title or due date, says which projects changed and which kept their own, and refuses a title conflict in any project before it writes
- [x] #8 Archive, remove, restore and delete of a workspace milestone change nothing in the projects
- [x] #9 With `--project web`, an unknown milestone that the workspace has is refused with the command that adds the project to it; inside `web` the message stays as it is
- [x] #10 With auto-commit on, each project commits its own changed files
- [x] #11 Command help, the workspace guide and CLI-INSTRUCTIONS.md describe the new commands and output
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Storage: `Milestone.projectMilestones` is read from and written to `project_milestones`. The one serializer of milestone files writes it, so rename, archive and restore keep it.
2. New `src/core/milestone-links.ts`: follow the links of a workspace milestone with the project keys of the workspace that owns the file, and collect every linked milestone once through nested workspaces.
3. New `src/core/milestone-progress.ts`: count tasks over the linked milestones and build the rows of `milestone list` for one project and for a workspace. It uses the scopes of `superproject-queries.ts`.
4. `MilestoneHandlers`: `linkMilestone`, `unlinkMilestone`, `addMilestone` with projects, and a rename that plans all projects first and then writes them. Each project uses its own Core, so it commits its own files.
5. `Core.normalizeMilestone`: name `backlog milestone link` when the workspace has the milestone and the command ran with `--project`.
6. CLI: open milestone records at a workspace root the way `doc` does, add `link` and `unlink`, print the list from the core rows.
7. Update help, the workspace guide and CLI-INSTRUCTIONS.md. Cover the flow over a nested workspace with a few tests, then try the compiled build in scratch workspaces.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Decisions made while building:
- A link is always read with the projects of the workspace that owns the file. Two levels can use the same key for different projects.
- `readMilestoneLinks` is the only walk over the links. It returns a tree and leaves out a link that leads back to a milestone above it, so links in a circle end. `uniqueMilestoneLinks` returns every link of the tree once. The rename and the progress both use it.
- A milestone shows the same number in every row. Only for links in a circle, which `workspace list` reports as an error, an inner row counts less.
- A milestone linked from a listed one never has its own row, also when the one above it is completed and not shown. A link that cannot be followed does not hide a row.
- The projects are written before the workspace milestone (add, link and rename). After a failure in the middle, the same command can run again and finish.
- A milestone with a link that cannot be followed is not complete, because the tasks behind the link are unknown.
- Archived linked milestones keep their title and due date in a rename. The output names them.
- `milestone list --archived` shows only the archived milestones of each project, without progress or linked milestones. So it reads no tasks and stays as fast as before.

Verification: tests over a nested workspace with auto-commit, the full suite, and the compiled build in scratch workspaces with three levels, a project outside the folder, two projects called web, a project shared by two workspaces, two workspaces that list each other, a missing folder, archived and deleted linked milestones, and a project opened alone. The list output of a single project is the same as in 2.0.2 for nine flag combinations.

The test "hard-kills a timed-out Git process group" fails sometimes on this Mac. It fails on main too and does not use the changed code.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
A workspace milestone can now be linked to a milestone in each project with `backlog milestone add --link` or `backlog milestone link`, and `backlog milestone list` at the workspace root shows the progress of all of them together. `milestone unlink` removes a link, and a rename also changes the linked milestones that still have the old title or due date.

The links are stored only in the file of the workspace milestone. The rules for links are in src/core/milestone-links.ts, the rules for progress and list rows are in src/core/milestone-progress.ts, and the changes over several projects are in MilestoneHandlers, so the browser and the terminal UI can use them later.

Not part of this task: the browser, the terminal UI, statistics, the board and the milestone filters.
<!-- SECTION:FINAL_SUMMARY:END -->
