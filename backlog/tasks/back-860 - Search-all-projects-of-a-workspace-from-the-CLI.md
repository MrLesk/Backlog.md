---
id: BACK-860
title: Search all projects of a workspace from the CLI
status: To Do
assignee:
  - '@claude'
created_date: '2026-12-01T21:42:41Z'
labels:
  - cli
dependencies:
  - BACK-853
  - BACK-854
references:
  - src/commands/workspace.ts
  - src/core/workspace.ts
  - src/core/search-service.ts
  - src/guidelines/cli-instructions/workspace.md
type: feature
ordinal: 453000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
A workspace lists several projects, and `backlog search` reads one of them: the project in the current folder, or the one named with `--workspace-project`. Finding where something was written down means running the search once per project and remembering which projects were skipped. The browser has the same gap, because its search covers only the open project.

Searching all projects starts in the CLI, so the search dialog of the browser can call the same core function afterwards and both give the same answer. Each project keeps its own search index and its own configuration, so results are grouped by project and are not ranked against each other. The documents and decisions owned by the workspace itself are part of the results.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 `backlog workspace search <query>` prints the matching tasks, documents and decisions of every project in the workspace file, and the documents and decisions owned by the workspace, grouped by project and named by workspace key and project name
- [ ] #2 Inside a project the matches and their order are the ones `backlog --workspace-project <key> search <query>` prints for that project
- [ ] #3 `--type` limits the results to tasks, documents or decisions, and `--limit` caps the results of each project
- [ ] #4 `--plain` prints text for people and agents, and `--json` prints the versioned JSON form in which every result names its workspace key
- [ ] #5 A project that cannot be read is named with the reason and does not hide the results of the other projects, in the way `backlog workspace list` reports such a project
- [ ] #6 The command only reads: it changes no file in any project
- [ ] #7 It finds the workspace file like the other workspace commands, including `--workspace-file`
- [ ] #8 `backlog workspace search --help` and the workspace CLI instructions describe the command with an example
- [ ] #9 The search across projects is one core function that takes the workspace and the query, so another interface can call it without going through the CLI
- [ ] #10 Tests cover results from two projects and from the workspace records, the type filter, the limit per project, the JSON form and a project that cannot be read
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 bun run check:types passes when TypeScript touched
- [ ] #2 bun run check . passes when formatting/linting touched
- [ ] #3 bun test (or scoped test) passes
<!-- DOD:END -->
