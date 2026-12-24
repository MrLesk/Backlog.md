---
id: BACK-1118
title: Refuse a milestone that does not exist when saving a task
status: Done
assignee:
  - '@claude'
created_date: '2026-12-24T17:26:54Z'
updated_date: '2026-12-24T17:47:52Z'
field_updated_at:
  status: '2026-12-24T17:47:52.491Z'
  content: '2026-12-24T17:47:52.491Z'
labels: []
dependencies: []
references:
  - https://github.com/MrLesk/Backlog.md/issues/919
modified_files:
  - src/cli.ts
  - src/core/backlog.ts
  - src/core/milestone-lifecycle.ts
  - src/core/milestones.ts
  - src/server/project.ts
  - src/ui/board.ts
  - src/utils/milestone-storage.ts
  - src/test/atomic-task-create.test.ts
  - src/test/cli-milestone-management.test.ts
  - src/test/core-move-tasks-to-status.test.ts
  - src/test/server-search-endpoint.test.ts
  - src/test/tui-app-shell.test.ts
  - groma/systems/backlog-md/containers/backlog-cli/components/milestones.md
type: bug
ordinal: 687000
workflow_history:
  - at: '2026-12-24T17:26:56Z'
    status: To Do
  - at: '2026-12-24T17:27:06Z'
    from: To Do
    status: In Progress
  - at: '2026-12-24T17:47:52Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3, 4, 5], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
GitHub issue #919: `backlog task create "x" -m m-77` succeeds when there is no milestone `m-77`. A typo is stored in the task file. Then `milestone list` shows a milestone without a file and `milestone rename` says that it does not exist. The mistake is easy to make and is usually found much later, when several tasks already carry the wrong value.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Creating or editing a task or a draft with a milestone that does not name exactly one existing milestone is refused, and nothing is written
- [x] #2 IDs, numeric aliases and titles are matched as before, active milestones first, and archived milestones are still accepted
- [x] #3 The error names the value and points to `backlog milestone list` and `backlog milestone add`; for a title that several milestones share it lists their IDs
- [x] #4 The CLI, the terminal UI and the browser follow one rule in core, and the browser API answers with a client error and the same message
- [x] #5 A task that already stores an unknown milestone is shown as stored, its other fields can be edited, and its milestone can be cleared or changed to an existing one
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Give core one rule for saving a milestone: `requireMilestoneId` in `src/core/milestone-lifecycle.ts`. It uses the lookup of `resolveMilestoneId`, which stays as it is for showing old values, and refuses what does not name exactly one milestone.
2. Use it in `Core` for create, edit and board moves, and for a milestone changed in the terminal UI's external editor.
3. Remove the lookups from the CLI and the server and delete `src/utils/milestone-storage.ts`.
4. Keep the rollback of a failed milestone rename or removal exact, because it puts back stored values that are not input.
5. Show a refused board move: a client error in the browser API, and the message in the footer of the terminal board.
6. Extend the CLI, server, board move, terminal board and editor tests. Show them failing before the change.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
BACK-380 and BACK-455 introduced the old behaviour. Neither gives a product reason for accepting unknown values.

An unchanged unknown value needs no special case. The browser sends the milestone only when the user changes it, and core checks it only when an edit contains it.

A task in the lane of a milestone that does not exist can still move inside that lane. Another task cannot move into it. The terminal board showed only one kind of refusal in its footer, so this one would have been silent. It now shows every refusal from core.

The rollback of a failed rename writes the stored values back without the rule. At that moment the old title does not exist, so an edit would be refused and the task would keep the wrong milestone.

Core now stores the milestone's ID for every value it accepts. In the external editor the text stays as typed; there core only refuses a changed milestone that does not exist.

Old tests that changed:
- Five board move tests used "Release 1" without a milestone file, and one server test used `m-2` in the same way. They now create the milestone and expect its ID.
- One terminal board test expects the ID instead of the title "Fair".
- Two rename tests and one plain view test need a title or an unknown ID in the task file. They now write it there directly. Their checks are the same.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
A task or draft can no longer be saved with a milestone that does not exist. The error names the value and points to `backlog milestone list` and `backlog milestone add`. When several milestones share the title, it lists their IDs. The CLI, the terminal UI and the browser use one rule in core, `requireMilestoneId`; the separate lookups in the CLI and the server are gone. IDs, numbers and titles match as before, and archived milestones are still accepted.

Tasks that already store an unknown milestone are shown as before. Their other fields can be edited, and the milestone can be cleared or replaced.

This can break scripts that pass a milestone title without a milestone file. They get an error now and need `backlog milestone add` first.

Verified with the type check, Biome, new tests that fail without the change, and a compiled build in scratch projects (CLI and browser API). The full suite passes except for one test in `scripts/update-nix.test.cjs`, which needs npm 12.2 and fails in the same way on unchanged `main` on this Mac.

Limit: milestones are read from the current checkout, so one that exists only on another branch counts as not existing.
<!-- SECTION:FINAL_SUMMARY:END -->
