---
id: BACK-801
title: Reject unknown statuses in task list and search
status: Done
assignee:
  - '@SAY-5'
created_date: '2026-11-13T18:33:00Z'
updated_date: '2026-12-25T22:11:48Z'
field_updated_at:
  status: '2026-12-25T21:57:17.648Z'
  content: '2026-12-25T22:11:48.877Z'
labels: []
dependencies: []
references:
  - https://github.com/MrLesk/Backlog.md/issues/1181
  - https://github.com/MrLesk/Backlog.md/issues/1415
  - https://github.com/MrLesk/Backlog.md/pull/1205
modified_files:
  - src/core/project-list-queries.ts
  - src/core/search-filters.ts
  - src/core/superproject-queries.ts
  - src/server/project.ts
  - src/utils/status-filter.ts
  - src/web/lib/api.ts
  - src/test/cli-search-command.test.ts
  - src/test/cli-task-list.test.ts
  - src/test/server-search-endpoint.test.ts
  - src/test/web-search-dialog.test.tsx
  - src/test/workspace-list.test.ts
type: bug
ordinal: 407000
workflow_history:
  - at: '2026-12-25T19:19:47Z'
    from: Done
    status: In Progress
    unchecked: {dod: [1, 2, 3]}
  - at: '2026-12-25T19:37:41Z'
    checked: {ac: [1, 2, 3, 4, 5], dod: [1, 2, 3]}
  - at: '2026-12-25T21:57:17Z'
    from: In Progress
    status: Done
    checked: {ac: [2]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
`backlog task list --status Bogus` and `backlog search --status Bogus` end with exit code 0 and list no task (issues #1181 and #1415). A person who types a wrong status cannot tell this from a status without tasks. `--exclude-status`, `--priority` and the task type filter (`--type` in `task list`, `--task-type` in `search`) already refuse unknown values.

The projects of a workspace can have different statuses. The maintainer decided on 2026-12-25 that Backlog refuses a status only when no project has it. So `task list --status "In Review"` works at a workspace root when only one project uses "In Review". This replaces the rule of BACK-1053 only for the two status filters. A task type or a priority that only some projects have is still refused.

The search dialog of the browser finds nothing for an unknown status and shows no error, because it searches while a person types.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 task list --status and search --status with a status the project does not have stop with exit code 1 and name the wrong value and the valid statuses, as --exclude-status does. Nothing is written to standard output, also with --json
- [x] #2 A configured status is found without regard to upper and lower case and spaces, and the flag can be repeated or take a comma-separated list. An accepted name also finds a task whose file writes the same status with other spaces
- [x] #3 At a workspace root, --status and --exclude-status accept a status when at least one project has it and refuse it when no project has it. That message lists the statuses of all projects, each name once, and carries no project tag
- [x] #4 The project switch in the terminal list of a workspace keeps working with such a filter: a project without that status shows an empty list, not an error
- [x] #5 A regression test fails without the change and passes with it
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. src/utils/status-filter.ts: compare the names of a status filter with the settings and with the tasks by one rule that ignores upper and lower case and spaces.
2. src/core/search-filters.ts: check --status and --exclude-status in one function for task list and search. At a workspace root it takes the statuses of all projects.
3. src/core/superproject-queries.ts: when one of the two filters is given, read the statuses of all projects of the workspace, also when the terminal view shows only some of them, and pass them to the check of every project.
4. src/server/project.ts and src/web/lib/api.ts: the browser search checks every filter except the typed status.
5. Extend the tests of task list, search, the workspace lists and the browser search. Show that the command tests fail without the change, and that the browser tests fail when that search checks the status.
6. Try the build in throwaway projects. Run the type check, Biome, all tests and codehygiene.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
`parseStatusFilters` checks both status filters for `task list` and `search`. A project allows its own statuses. At a workspace root, every project checks the filters against the statuses of all projects (`readWorkspaceStatuses`). So all projects accept the same names and give the same message.

`src/utils/status-filter.ts` compares typed names, settings and tasks without letter case and spaces. Otherwise `--status Todo` would miss a task file that says `To Do`.

The browser search uses `searchQueryForBrowser`, which checks every filter except the typed status.

A status that was removed from the settings is refused, as with `--exclude-status`. `task list` still shows its tasks under their own heading.

Evidence: the new command tests fail on the original source. The browser tests fail when that search checks the status. Full test run: 2197 pass, 2 fail. `scripts/update-nix.test.cjs` needs npm 12.2.0. One test in `tui-app-shell.test.ts` timed out under load and passes alone.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
`task list` and `search` refuse a status that is not in the settings, with exit code 1 and the list of valid statuses. At a workspace root, a status is refused only when no project has it. The browser search finds nothing for an unknown status and shows no error.
<!-- SECTION:FINAL_SUMMARY:END -->
