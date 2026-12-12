---
id: BACK-918
title: >-
  Let the CLI task list and task view read across active branches when
  cli_reads_active_branches is set
status: Done
assignee: []
created_date: '2026-12-11T01:10:29Z'
updated_date: '2026-12-11T01:10:43Z'
labels: []
dependencies: []
references:
  - https://github.com/MrLesk/Backlog.md/issues/1142
modified_files:
  - README.md
  - ADVANCED-CONFIG.md
  - src/cli.ts
  - src/core/backlog.ts
  - src/core/config-schema.ts
  - src/file-system/config-serialization.ts
  - src/file-system/operations.ts
  - src/guidelines/cli-instructions/overview.md
  - src/types/index.ts
  - src/test/cli-reads-active-branches.test.ts
  - src/test/config-commands.test.ts
type: enhancement
ordinal: 498000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The command-line `task list`, `task view` and `task <id>` read the working copy alone, deliberately, so they stay fast on slow networks, while the TUI board and the Web UI read task status across active branches. A project that wants those three reads to agree with the board has no way to say so: the same task reads To Do in `task list` while the board shows the In Progress its feature branch carries.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 With cli_reads_active_branches unset, task list, task view and task <id> read the working copy exactly as before
- [x] #2 With cli_reads_active_branches: true, task list, task view and task <id> report the status the board reports, across active branches
- [x] #3 backlog config get, set and list handle cliReadsActiveBranches, a non-boolean value is rejected, and the YAML key round-trips through the config file
- [x] #4 The README, ADVANCED-CONFIG.md and the CLI agent overview document the key
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Add BacklogConfig.cliReadsActiveBranches (YAML cli_reads_active_branches, default off), parsed and serialized beside check_active_branches; Core.cliReadsActiveBranches() reads it; the task list (plain, JSON and interactive loaders), task view and task <id> pass it as includeCrossBranch; the declarative config schema lists the key for config get, set and list as a CLI-only boolean; the README, ADVANCED-CONFIG.md and the CLI agent overview document it; a CLI test reads one task To Do on main and In Progress on a feature branch with the key off and on, and the config suite round-trips the key.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Lifecycle writes still resolve the working copy. The other non-interactive reads (search, statistics, board export and the workspace task view) are not covered by the key and stay on the working copy.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
An opt-in key, off by default, makes task list, task view and task <id> read across active branches like the board. Verified with bun run check:types, bun run check, and bun test src/test/cli-reads-active-branches.test.ts src/test/config-commands.test.ts; the new CLI test fails with the routing removed.
<!-- SECTION:FINAL_SUMMARY:END -->
