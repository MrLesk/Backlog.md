---
id: BACK-1022
title: Show the milestone name in task view
status: Done
assignee:
  - '@claude'
created_date: '2026-12-15T21:52:38Z'
updated_date: '2026-12-15T22:42:24Z'
field_updated_at:
  status: '2026-12-15T22:42:11.268Z'
  assignee: '2026-12-15T22:25:57.017Z'
  content: '2026-12-15T22:42:24.277Z'
labels: []
dependencies: []
references:
  - src/core/task-detail.ts
  - src/formatters/task-plain-text.ts
modified_files:
  - src/test/cli-milestone-management.test.ts
  - src/core/task-detail.ts
  - src/formatters/task-plain-text.ts
  - src/test/workspace-list.test.ts
type: enhancement
ordinal: 601000
workflow_history:
  - at: '2026-12-15T21:52:39Z'
    status: To Do
  - at: '2026-12-15T22:25:57Z'
    from: To Do
    status: In Progress
  - at: '2026-12-15T22:42:03Z'
    checked: {ac: [1, 2, 3, 4, 5, 6], dod: [1, 2, 3]}
  - at: '2026-12-15T22:42:11Z'
    from: In Progress
    status: Done
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Tasks store a milestone by ID so that a rename does not touch every task. `backlog task view --plain` prints that stored value, so a reader sees "Milestone: m-0" and has to run `backlog milestone list` to learn which milestone it is. The terminal UI and the web already show the title for the same task. The line was written when tasks stored the title and was not updated when storage moved to IDs.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 `backlog task view <id> --plain` shows the milestone's title on the Milestone line, with its ID.
- [x] #2 After `backlog milestone rename`, the same view shows the new title without the task file changing.
- [x] #3 A task whose milestone is archived shows that milestone's title.
- [x] #4 A task whose milestone value matches no milestone shows the stored value, as today.
- [x] #5 `backlog draft view --plain` and `task view --plain` from a workspace root show the same line.
- [x] #6 `task view --json` and `task list --json` keep `milestone` as the stored ID.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. In loadTaskDetail (src/core/task-detail.ts), when the task has a milestone, resolve the stored value against active and archived milestone files with the core resolver resolveMilestoneId (the one the web task properties use) and attach the matching record as resolvedMilestone { id, title } on TaskDetail. No match leaves it absent.
2. formatTaskPlainText prints "Milestone: <title> (<id>)" from resolvedMilestone and the stored value alone when it is absent. Every plain task and draft view, project and workspace, goes through loadTaskDetail, so all get the same line.
3. JSON output is an explicit field mapping (src/formatters/json-output.ts) and keeps milestone as the stored value; no change there.
4. Tests: one CLI flow test in src/test/cli-milestone-management.test.ts (task view, draft view, rename without file change, archived milestone, unknown value, task view and task list JSON) written to fail first; extend the workspace-root task view check in src/test/workspace-list.test.ts.
5. Run check:types, check, focused and full tests, codehygiene; commit on the task branch for the coordinator to land on main.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
loadTaskDetail now attaches resolvedMilestone { id, title } when the stored milestone value names an active or archived milestone file. It reuses resolveMilestoneId, the rule the CLI and web use to turn milestone input into the stored ID, so a legacy title-stored value also shows "Title (m-N)". formatTaskPlainText prints "Milestone: <title> (<id>)" from it, and the stored value alone when nothing matches. JSON is an explicit field mapping and is unchanged.

Tests: new CLI flow test "shows the milestone title with its ID in plain task and draft views" (cli-milestone-management.test.ts) covers AC 1-4, draft view (AC 5) and JSON (AC 6); the workspace-root task view check in workspace-list.test.ts covers AC 5 from a workspace root. Both failed before the fix (printed "Milestone: m-0") and pass after.

Checks: check:types and check pass. Full bun run test: 1889 pass, 4 fail = the 3 known environment-only update-nix failures plus one intermittent ContentStore file-watcher timing test, which also failed alone at random (a different watcher test each time) and does not run the changed code.

Not changed: the terminal UI and web still resolve the title with their own resolvers; moving them onto resolvedMilestone is a possible follow-up.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Plain task and draft views now print the milestone name with its ID, for example "Milestone: Spring Refresh (m-0)", in a project and from a workspace root. The name is resolved once in loadTaskDetail (resolvedMilestone on TaskDetail) against active and archived milestone files with the existing core resolver resolveMilestoneId, so a rename or archive shows up without touching task files and a legacy title-stored value also resolves. A value that matches no milestone file prints as stored, as before. JSON output keeps milestone as the stored value. Verified by a new CLI flow test and an extended workspace test, both failing before the fix. Follow-up option: the terminal UI and web could display resolvedMilestone instead of resolving the title themselves.
<!-- SECTION:FINAL_SUMMARY:END -->
