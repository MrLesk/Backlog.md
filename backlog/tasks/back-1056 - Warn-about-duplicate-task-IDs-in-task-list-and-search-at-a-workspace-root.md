---
id: BACK-1056
title: Warn about duplicate task IDs in task list and search at a workspace root
status: Done
assignee:
  - '@claude'
created_date: '2026-12-15T22:31:15Z'
updated_date: '2026-12-16T00:38:22Z'
field_updated_at:
  status: '2026-12-16T00:38:22.479Z'
  assignee: '2026-12-16T00:19:24.109Z'
  content: '2026-12-16T00:38:17.190Z'
labels: []
dependencies: []
references:
  - src/cli.ts
  - src/utils/duplicate-detection.ts
modified_files:
  - src/test/workspace-list.test.ts
  - src/commands/subproject-read.ts
  - src/utils/duplicate-detection.ts
type: bug
ordinal: 635000
workflow_history:
  - at: '2026-12-15T22:31:16Z'
    status: To Do
  - at: '2026-12-16T00:19:24Z'
    from: To Do
    status: In Progress
  - at: '2026-12-16T00:32:46Z'
    checked: {ac: [1, 2, 3], dod: [1, 2, 3]}
  - at: '2026-12-16T00:32:50Z'
    from: In Progress
    status: Done
  - at: '2026-12-16T00:34:36Z'
    from: Done
    status: In Progress
  - at: '2026-12-16T00:38:17Z'
    checked: {ac: [2, 4]}
  - at: '2026-12-16T00:38:22Z'
    from: In Progress
    status: Done
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Inside a project, `task list` and `search` print a warning and exit with an error while duplicate task IDs exist, and the warning text says so. At a workspace root both commands return before that check and exit 0, so a duplicate in a mounted project shows only when someone runs a command inside that project. People and agents who work from the root never learn that two files share an ID.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 At a workspace root, `task list` and `search` print the duplicate-ID warning for every project that holds duplicates, naming the project.
- [x] #2 They then exit with the same error code as inside that project, and their plain and JSON output follow the project's behaviour: plain still prints the rows, JSON leaves stdout empty.
- [x] #3 A workspace without duplicates prints no warning and exits 0, as today.
- [x] #4 At a workspace root each warning's last line names `backlog --project <project> doctor` for its project, and that command works from the root; a project's warning is unchanged.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. In a project, task list and search (when it searches tasks) print formatDuplicateTaskIdWarning to stderr and set exit code 1 (src/cli.ts printDuplicateIntegrityWarning). With --plain the results still print; with --json stdout stays empty.
2. In src/commands/subproject-read.ts add one helper that checks the root and each project the workspace can read with findLocalDuplicateTaskIds and prints the same warning to stderr after the project's row tag ([api], [root]), setting exit code 1 and returning whether any project has duplicates.
3. Call it from runSuperprojectTaskList and from runSuperprojectSearch when the search includes tasks (no --type, or --type includes task), after option validation and before any output mode; with --json return before printing, as a project does.
4. Give formatDuplicateTaskIdWarning an optional doctor command (default `backlog doctor`, so a project's warning is unchanged); the root passes `backlog --project <tree path> doctor`, or `--project .` for the root.
5. Skip unreadable projects in the helper, because the list or search already reports them, so that warning is not printed twice.
6. CLI test in src/test/workspace-list.test.ts in a temporary workspace with a leaf project and a nested leaf: clean workspace exits 0 without a warning; with duplicates, task list and search exit 1, stderr equals each project's own warning after its tag with the --project doctor command, plain still lists rows, JSON stdout is empty; the printed doctor command works from the root; search --type document stays clean.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Inside a project, task list and search (when task results are searched) print formatDuplicateTaskIdWarning to stderr and set exit code 1; with --plain the results still print, with --json nothing is printed on stdout (src/cli.ts printDuplicateIntegrityWarning, BACK-800).

At a workspace root, runSuperprojectTaskList and runSuperprojectSearch now call printDuplicateTaskIdWarnings (src/commands/subproject-read.ts) after option validation and before any output mode. It checks the root and every readable project with findLocalDuplicateTaskIds and prints the same warning to stderr after the project's row tag ([api], [root]), setting exit code 1. Search calls it only when task results are searched (no --type, or --type includes task), as in a project.

Per AC #2 the workspace JSON and plain output on stdout is unchanged, so `--json` at a root still prints its envelope (valid JSON) while exiting 1. This differs from a project, which prints no JSON while duplicates exist.

The helper reads the project tree with resolveSubprojectTree and skips projects with an error instead of using loadReadableScopes, because loadReadableScopes prints "Cannot read project" and the list or search that follows prints it again; checked by hand with a missing project and a project with a malformed config (each reported once).

The duplicate check reads the task files directly (no content store), as the terminal view's startup warning does, so it does not start a second content store per project.

Round 2 (coordinator review): AC #2 first said the root's JSON and plain output stay unchanged, so the root kept printing its JSON while exiting 1. That was a scoping error. CLI-INSTRUCTIONS.md documents that one-shot errors leave stdout empty, write a concise message to stderr and exit nonzero, and a workspace root reuses each project's behaviour, so `--json` at a root with duplicates now leaves stdout empty, as in a project. AC #2 is corrected to say so. AC #4 is added because `backlog doctor` refuses at a workspace root and asks for --project, so the root warning suggests `backlog --project <project> doctor`.

Round 2 implementation: printDuplicateTaskIdWarnings now returns whether any project has duplicates, and both callers return before printing when the output mode is JSON, the same check a project makes. formatDuplicateTaskIdWarning takes an optional doctorCommand that defaults to `backlog doctor`, so the project warning and `backlog doctor` output are unchanged. The root passes `backlog --project <treePath or id> doctor`; tree paths are slugs joined by `/`, which `--project` accepts. Checked from a root that `backlog --project shop/web doctor` (nested leaf, in the test) and `backlog --project . doctor` (root records, by hand) both show the repair preview. Also corrected the formatter comment, which still said the MCP shows the warning.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
At a workspace root, `task list` and `search` now behave as inside each project while duplicate task IDs exist. For each project with duplicates (root included) they print the project's warning to stderr after its row tag, such as `[api]`, and exit 1. Plain output still lists the rows. `--json` leaves stdout empty, as a project does and as CLI-INSTRUCTIONS.md documents for one-shot errors. Before, both commands exited 0 without a warning.

At the root the warning's last line names `backlog --project <project> doctor` (or `--project .` for the root's own records), because `backlog doctor` there asks for a project. A project's warning is unchanged.

What changed: src/commands/subproject-read.ts has one helper, printDuplicateTaskIdWarnings, that uses the project's detection (findLocalDuplicateTaskIds) and the one shared warning (formatDuplicateTaskIdWarning). runSuperprojectTaskList and runSuperprojectSearch (when task results are searched) call it and return before printing JSON. formatDuplicateTaskIdWarning takes an optional doctor command that defaults to `backlog doctor`.

Verification: the test in src/test/workspace-list.test.ts uses a leaf and a nested leaf project. It fails on main (exit 0) and on the first round (old doctor line, JSON printed), and passes now. It checks: a clean workspace exits 0 with empty stderr; with duplicates, plain and JSON task list and search exit 1; stderr equals each project's own warning after its tag with the --project doctor command; plain lists the rows; JSON stdout is empty; `backlog --project shop/web doctor` run from the root shows the repair preview; `search --type document` stays clean. `--project . doctor` was checked by hand. bun run check:types and bun run check . pass. workspace-list, cli-pipe-output, cli-doctor, duplicate-task-repair, unified-view-loading and cli-task-view-edit pass (105 tests). In round 1 the full bun run test passed except the three known scripts/update-nix.test.cjs failures (local Node v24).
<!-- SECTION:FINAL_SUMMARY:END -->
