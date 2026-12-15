---
id: BACK-1004
title: >-
  Return the same compact JSON entries from workspace lists and search as from a
  project
status: To Do
assignee: []
created_date: '2026-12-15T21:52:19Z'
labels: []
dependencies: []
references:
  - src/commands/subproject-read.ts
  - src/formatters/json-output.ts
  - src/core/superproject-queries.ts
type: bug
ordinal: 583000
workflow_history:
  - at: '2026-12-15T21:52:20Z'
    status: To Do
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Scripts and agents that read `backlog task list --json` get two different records for one task. In a project an entry is the documented compact summary of about 670 bytes. At a workspace root the same command prints the internal task object: `assignee` instead of `assignees`, the whole Markdown body in `rawContent` and an absolute `filePath`, about 2,200 bytes per task. `draft list --json` does the same, and `search --json` names the project `subproject` and prints each project's absolute directory. CLI-INSTRUCTIONS.md promises that raw Markdown and absolute paths are never exposed. A list holds summaries; details come from `task view`.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 At a workspace root, each `task list --json` entry has exactly the fields of the same task in its project's `task list --json`, plus `project`, `treePath` and `projectName`.
- [ ] #2 At a workspace root, each `draft list --json` entry has exactly the fields of the same draft in its project's `draft list --json`, plus the same three project fields.
- [ ] #3 At a workspace root, each `search --json` result has `type` and `data` exactly as in a project, plus the same three project fields, and no `subproject` or `root`.
- [ ] #4 No workspace list or search JSON output contains raw Markdown or an absolute path, including with `--watch`, `--completed` and `--archived`.
- [ ] #5 CLI-INSTRUCTIONS.md states which fields a workspace entry adds to the project entry.
- [ ] #6 Every project-level JSON output, including `--project <id> task list --json`, is byte-for-byte unchanged.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 bun run check:types passes when TypeScript touched
- [ ] #2 bun run check . passes when formatting/linting touched
- [ ] #3 bun test (or scoped test) passes
<!-- DOD:END -->
