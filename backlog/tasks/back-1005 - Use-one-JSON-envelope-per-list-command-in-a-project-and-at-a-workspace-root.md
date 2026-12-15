---
id: BACK-1005
title: Use one JSON envelope per list command in a project and at a workspace root
status: To Do
assignee: []
created_date: '2026-12-15T21:52:20Z'
labels: []
dependencies:
  - BACK-1004
references:
  - src/commands/subproject-read.ts
  - src/formatters/json-output.ts
type: bug
ordinal: 584000
workflow_history:
  - at: '2026-12-15T21:52:21Z'
    status: To Do
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The same command returns a different envelope depending on where it runs. `task list --json` is documented as kind `task-list`, with `total` and `nextSkip` only when the list is cut. At a workspace root it prints kind `workspace-task-list` and always prints `total`, `skip` and `nextSkip`. Seven workspace kinds exist and none is documented. A script written from the documentation breaks when its folder becomes a workspace. None of these kinds has shipped, so 2.0 is the moment to settle it.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 `task list`, `draft list`, `search`, `doc list`, `doc search`, `decision list` and `decision search` print the same `kind` with `--json` in a project and at a workspace root.
- [ ] #2 At a workspace root `total` and `nextSkip` appear only when `--skip` or `--max-count` cut the list, as documented for a project, and `skip` is not printed.
- [ ] #3 An entry carries `project`, `treePath` and `projectName` exactly when the command ran across a workspace.
- [ ] #4 CLI-INSTRUCTIONS.md describes one envelope per command and how to recognise a workspace result.
- [ ] #5 Project-level JSON output is byte-for-byte unchanged.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 bun run check:types passes when TypeScript touched
- [ ] #2 bun run check . passes when formatting/linting touched
- [ ] #3 bun test (or scoped test) passes
<!-- DOD:END -->
