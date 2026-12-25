---
id: BACK-934
title: Explain optional Groma links in Backlog help and shipped guides
status: Done
assignee:
  - '@codex'
created_date: '2026-12-12T01:01:23Z'
updated_date: '2026-12-12T01:05:00Z'
labels: []
dependencies: []
references:
  - src/cli.ts
  - src/guidelines/cli-instructions/overview.md
modified_files:
  - src/cli.ts
  - src/ui/root-entry.ts
  - src/guidelines/cli-instructions/overview.md
  - src/guidelines/cli-instructions/workspace.md
  - src/guidelines/cli-instructions/task-creation.md
  - src/guidelines/cli-instructions/task-execution.md
  - src/guidelines/human-instructions/overview.md
  - src/guidelines/human-instructions/authoring.md
type: docs
ordinal: 514000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
A person or agent with the installed Backlog CLI can see the reference flags but has no guidance on how to find the right element in a nested project, set up the map or preserve the list of files already changed.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Help and human instructions show how to open or set up Architecture, inspect saved links in the terminal and link a task to Groma.
- [x] #2 Agent instructions for single projects and workspaces explain project selection, planned references and replacing the complete modified file list. The examples work with the installed CLI.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Verify current help, the Groma Backlog guide and the actions available in the browser and terminal.
2. Add focused examples to task and browser help and to the relevant human and agent guides, leaving repository instructions alone.
3. Check compiled help, exercise link creation and editing on an isolated nested project, and run scoped tests and repository checks.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Checked the clean compiled CLI for root, browser, task create, edit and view help and both instruction modes in a workspace and selected child. In a disposable nested project, looked up the file owner in Groma, created a linked task, appended a path and verified that repeated --modified-file flags replace the full list. Groma read the task once with both links and paths at the leaf, parent and root. Types, Biome, build and 52 focused tests passed. Code Hygiene reviewed the TypeScript and the Markdown was reviewed against command output.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Help and guides show how to open the optional map, use Ctrl+G, match project keys by path, connect planned work and keep changed files accurate. Repository agent files are unchanged.
<!-- SECTION:FINAL_SUMMARY:END -->
