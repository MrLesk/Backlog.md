---
id: BACK-1053
title: Give task filters at a workspace root the same results as in each project
status: Done
assignee:
  - '@claude'
created_date: '2026-12-15T22:23:51Z'
updated_date: '2026-12-16T02:37:23Z'
field_updated_at:
  status: '2026-12-16T02:08:07.968Z'
  assignee: '2026-12-16T01:47:49.799Z'
  content: '2026-12-16T02:37:23.147Z'
labels: []
dependencies:
  - BACK-1004
references:
  - src/core/superproject-queries.ts
  - src/cli.ts
modified_files:
  - src/core/project-list-queries.ts
  - src/utils/list-window.ts
  - src/cli.ts
  - src/core/superproject-queries.ts
  - src/commands/subproject-read.ts
  - src/utils/entity-id.ts
  - src/ui/superproject-tui.ts
  - src/test/workspace-list.test.ts
  - src/commands/report-refusal.ts
  - src/utils/priority-config.ts
type: bug
ordinal: 632000
workflow_history:
  - at: '2026-12-15T22:23:53Z'
    status: To Do
  - at: '2026-12-16T01:47:49Z'
    from: To Do
    status: In Progress
  - at: '2026-12-16T02:07:07Z'
    checked: {ac: [1, 2, 3, 4], dod: [1, 2, 3]}
  - at: '2026-12-16T02:08:07Z'
    from: In Progress
    status: Done
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
At a workspace root, `task list` filters through its own implementation instead of each project's list query, and the results differ. In the review playground, `--assignee sam` finds 6 tasks at the root and none in the project, `-m spring` finds none at the root and 5 in the project, and `--priority bogus` exits 0 at the root but fails in a project. People and agents get wrong lists without any warning. No logic may differ between scopes: the workspace list should run each project's own query and merge the results.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Every `task list` filter at a workspace root returns, for each project, exactly the tasks the same filter returns inside that project.
- [x] #2 An invalid filter value fails at a workspace root with the same message and exit code as in a project.
- [x] #3 Filters of `draft list` and `search` at a workspace root also use each project's own query.
- [x] #4 Rows keep their project labels, order and format in plain and JSON output.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Move the project `task list` filter checks and query out of runTaskList (src/cli.ts) into one core module, src/core/task-list-query.ts: parse the options against one project's configuration (same checks, same order, same messages, refused with RecordRefusedError), then read the tasks the query selects in that project. The project command keeps its sorting, limit, paging and output.
2. Do the same for the `search` filters: the type checks stay once per command; the per-project value checks (exclude-status, task-type, priority, limit) and the search call move next to the task list query.
3. Workspace root: collectSuperprojectTasks and collectSuperprojectSearchHits parse and run that query in every project, then merge as today (scope order, --sort and --limit across projects, search by score). Drafts use one shared project draft read. Delete the root's own filter code (parseFilterCriteria, taskMatchesCriteria and helpers) and the duplicated option checks in subproject-read.ts.
4. Refusals: a value every project refuses prints the project message unchanged with exit 1. A value only some projects refuse prints the first refusing project's message after its tag. --parent: projects without that task contribute no rows; not found in any project is refused like in a project.
5. Tests in src/test/workspace-list.test.ts (own describe block): each filter at the root returns per project the same task IDs as `--project <p>`, for task list and search; drafts; invalid values match the project message and exit code.
6. Evidence: compare root and project output on a throwaway workspace before and after; project output stays byte-identical.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Shared query module: src/core/project-list-queries.ts (the plan said task-list-query.ts; it also holds the draft and search queries, so it is named for all three). The project commands in src/cli.ts and the workspace collectors in src/core/superproject-queries.ts both call it. The root's own filter code (SuperprojectFilterOptions, parseFilterCriteria, taskMatchesCriteria, parentMatches and the duplicated option checks in src/commands/subproject-read.ts) is deleted.

Refusals: core and the option readers throw RecordRefusedError; the CLI prints it once, with reportRefusal in src/commands/report-refusal.ts. readPositiveIntegerOption and readListWindow (src/utils/list-window.ts) only throw; nothing in that module prints. The priority check used by task list, search and task edit is canonicalPriority in src/utils/priority-config.ts.

Refusal rule at a workspace root: a refusal every project gives alike prints exactly as a project prints it. A refusal only some projects give (a value one project's configuration lacks) prints the first refusing project's message after its tag, for example `[web] Invalid exclude-status: In Review. ...`.

--parent at a workspace root: only the project that has the parent task lists its children. It is refused when no project has it, and when several projects have it (a bare `--parent 2` matching API-2 and WEB-2), with the same "exists in multiple projects" message `task view` gives for an ID several projects share (multipleProjectsMessage in src/core/superproject-queries.ts, used by both). The terminal view's project filter only narrows rows the command already accepted, so there a parent outside the chosen projects lists nothing instead of failing inside the open view.

--limit and --sort at a workspace root apply to the merged rows of all projects by design: `task list --limit 3` and `search --limit 2` print at most 3 and 2 rows in all, not per project.

Evidence (throwaway workspace with root, api, shop, shop/web; 58 commands in 5 contexts, before = 586fa622, the base after the rebase onto main, after = this change; a first capture on 55ec2738 gave byte-identical before outputs):
- Project contexts (".", api, shop/web): every output byte-identical before and after.
- Root rows per project versus the same command in that project: 23 mismatches before (for example --assignee sam listed 9 tasks at the root and none in api; -m spring listed none at the root and API-1, API-2 in api; search --priority/--task-type/--modified-file were ignored at the root), 0 after except search --limit 2, which limits the merged list by design.
- --priority bogus, --type epic, --limit 0, --parent API-99 and an empty --parent now fail at the root with the project's message and exit 1 (before: exit 0, with every row or with "No matching tasks across workspace projects."). --parent 2 now fails with "Task 2 exists in multiple projects (api, web). Pass --project <project> to choose one.", as `task view 2` does (before: it listed API-2.1 and WEB-2.1 together).
- Unfiltered task list, draft list and search at the root (plain, JSON, --sort, --count, paging, --archived, --completed): byte-identical before and after.
- search --type bogus at the root now warns and searches every type, as a project does (before: no results).

Known difference: with duplicate task IDs, root search prints the duplicate warning before a refused filter; a project prints only the refusal. Draft list at the root now warns about an unreadable project, like task list and search, instead of skipping it silently.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Task list, draft list and search at a workspace root now run each project's own query and merge the rows, so a filter selects at the root exactly what it selects in each project.

- New src/core/project-list-queries.ts holds the option checks and reads of `task list`, `draft list` and `search` for one project. The project commands in src/cli.ts and the workspace collectors in src/core/superproject-queries.ts both use it; the root's own filter code and duplicated option checks are gone.
- An invalid value fails at the root with the project's message and exit 1. A value only some projects refuse names the first such project with its tag. A --parent task found in no project is refused, and so is one several projects share, with the message `task view` gives for such an ID. --limit and --sort apply to the merged rows by design.
- Refusals are thrown as RecordRefusedError and printed once by the CLI (src/commands/report-refusal.ts); the list window and integer option readers only throw. The priority check lives in src/utils/priority-config.ts.
- Project output is byte-identical before and after; root rows keep their project tags, order and format in plain and JSON.

Tests: a "workspace filters" block in src/test/workspace-list.test.ts compares root and project JSON for 13 task list filters and 4 search filters, root and project refusals, and the --parent rules. It fails on the previous code and passes now. Checks: check:types, `bun run check .`, focused tests (workspace-list, cli-task-list, cli-search-command, cli-json-output, cli-records-2-0, promote-task-answer, cli-and-workspace-statistics and others, plus the interactive task list tests); no full suite, as instructed.
<!-- SECTION:FINAL_SUMMARY:END -->
