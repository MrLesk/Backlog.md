---
id: BACK-834.1
title: Read a workspace file and list its projects from the CLI
status: Done
assignee:
  - '@codex'
created_date: '2026-11-23T20:53:00Z'
updated_date: '2026-11-30T01:08:00Z'
labels:
  - core
dependencies: []
references:
  - https://github.com/MrLesk/Backlog.md/issues/1069
  - src/core/backlog.ts
  - src/cli.ts
  - src/file-system/operations.ts
  - src/formatters/json-output.ts
  - src/guidelines/cli-instructions/overview.md
modified_files:
  - src/file-system/workspace.ts
  - src/test/workspace-list.test.ts
  - src/core/workspace.ts
  - src/commands/workspace.ts
  - src/cli.ts
  - src/guidelines/cli-instructions/overview.md
  - src/utils/terminal-status.ts
  - scripts/smoke-compiled-build.ts
parent_task_id: BACK-834
priority: medium
type: feature
ordinal: 431000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
First step of the parent task. Before a browser can show several projects, Backlog needs one place that names them and a CLI command that reads it, because new capabilities start in the CLI and the shared model.

GitHub issue #1069 proposes an explicit file (`backlog-workspace.yml`) and read-only commands with one core per repository. The maintainer accepted a workspace file on 2026-10-11. This subtask adds the file and a read-only listing. It changes no project.

To settle with the maintainer at plan review: the file name and where it is looked for; the command name (issue #1069 uses `workspace`, and the top-level unit is called a Project); and whether projects are added by commands or by editing the file.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 A workspace file names projects by path, relative to the file or absolute, with an optional display name. It is human-readable and documented.
- [ ] #2 A read-only CLI command lists the projects of a workspace with name, path, task prefix and the number of tasks per status, in plain text and in versioned JSON.
- [ ] #3 Each project is read through its own core, so its configured statuses, prefixes and folders apply.
- [ ] #4 A listed path that is missing or is not a Backlog project is reported for that entry, and the other projects are still listed.
- [ ] #5 Two entries that resolve to the same project are reported instead of being listed twice.
- [ ] #6 The command changes nothing in any project and nothing in the workspace file.
- [ ] #7 CLI help and the shipped CLI instructions describe the file and the command.
- [ ] #8 Tests use temporary directories with two or more projects, including a missing path and two projects with the same task prefix.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [ ] #2 bun run check . passes when formatting/linting touched
- [ ] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Approved by Alex, November 30.
1. Public interface. Run `backlog workspace list` from the folder containing `backlog-workspace.yml`, or supply `--file <path>`. Use the effective CLI directory (including BACKLOG_CWD) to resolve that argument. Project entries are explicit. Edit the YAML file to add or remove a project. The read-only command runs outside any Backlog project.
2. Workspace format. Under `projects`, put each checkout under a unique, stable short key. Each value has a required `path` and optional display `name`. Relative checkout paths start at the workspace file. Absolute paths also work. The key identifies a project to later browser routes, even when two projects have the same task prefix or display name.
3. Put reading the workspace file and resolving its project entries in a small shared workspace module. Use the existing YAML parser, report malformed manifests clearly, and detect duplicate real checkout paths before opening any project. A missing, invalid, or duplicate project gets an error entry while the other projects remain usable. Look for configuration in the named root, including the existing custom backlog folder rules.
4. Use one Core per valid project to read its configuration and the current checkout's active tasks. Get its prefix and count tasks in configured status order, including zero counts and retaining actual unlisted statuses. Use the canonical read-only task and config paths, with no file changes, watchers or remote refreshes. Keep output in manifest order.
5. Register the CLI with Commander, human help and the machine-readable help used by existing commands. Use the existing --plain/--json rules and the schemaVersion/kind envelope for a workspace list. Add a real workspace YAML example and command to the shipped CLI instructions.
6. Exercise the real CLI in temporary directories with two projects sharing TASK-1, separate names and statuses, a custom backlog location, relative and absolute paths, a missing project and two paths to the same project. Compare file contents before and after. Verify errors, plain/JSON output, shipped help and instructions; run focused tests, types and Biome. Obtain the required cold simplicity and full-context complexity reviews.

For the no-write acceptance criterion, run project migration only after Commander identifies the action, and skip it for workspace commands. Use Core.loadWorkingCopyTasks() for active tasks in the named checkout and core.filesystem.loadConfig() to read the project. Include the invoking legacy project in the no-write regression alongside the listed projects.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Verified the existing Core reads against two temporary CLI-created projects. Both contain TASK-1; one uses a custom tracker folder. Counts stayed separate (API: 0/1/1, Web: 1/0/0), a nonexistent root reported no configuration, and the complete file tree, contents and modification times were unchanged. Statistics and Milestones already have distinct callers and scopes. Wiring a new production flow starts at the workspace command/file contract awaiting maintainer review.

November 30: Alex approved the workspace command, file discovery, YAML entries with stable keys and editing the file to manage projects. Proceeding with the recorded plan.

The packaged command and source tests cover equal task IDs, custom folders and statuses, explicit and default workspace discovery, a legacy invoking checkout, project errors, duplicate directories and YAML keys. Stored checkout files and the manifest stayed byte-identical. Numeric status display order, YAML keys that resemble numbers or booleans, and file identity across symlinks and case-insensitive aliases were verified. Compiled CLI help and instructions show the file format and command. Two type checkers, Biome, 40 focused tests and the full compiled smoke passed. Independent reviews prompted a regression check for a leading argument separator in the built CLI.

The server integration review reproduced two distinct checkout roots configured to use one Backlog data directory. The shared workspace reader now checks the physical directory selected by the same resolver the FileSystem uses. Both entries report the conflict. The new real CLI regression failed before the change and passed after; all six workspace tests, both type checks, Biome and the compiled smoke passed.

A valid root configuration can name a data folder that does not yet exist. An integration regression reproduced the prior ENOENT result. The shared reader now identifies an intended folder relative to its nearest existing directory without creating anything, so this checkout lists zero active tasks and two entries targeting that same future folder both report the conflict. Direct reader verification, all seven workspace tests, both type checks, Biome and packaged smoke passed.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Added a read-only workspace listing for multiple checkouts. The YAML file gives each project a stable key. The CLI uses its own Core for each checkout, reports unavailable entries independently, and prints plain text or versioned JSON. The CLI help and shipped instructions document the format. Temporary multi-project tests, both type checks, Biome and the packaged CLI smoke passed.
<!-- SECTION:FINAL_SUMMARY:END -->
