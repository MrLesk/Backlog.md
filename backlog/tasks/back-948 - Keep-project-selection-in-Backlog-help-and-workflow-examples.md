---
id: BACK-948
title: Keep project selection in Backlog help and workflow examples
status: Done
assignee:
  - '@codex'
created_date: '2026-12-12T18:28:05Z'
updated_date: '2026-12-12T18:36:29Z'
labels: []
dependencies: []
references:
  - src/commands/help-schema.ts
  - src/commands/instructions.ts
  - src/cli.ts
modified_files:
  - src/test/workspace-list.test.ts
  - src/utils/list-window.ts
  - src/commands/help-schema.ts
  - src/commands/instructions.ts
  - src/guidelines/cli-instructions/workspace.md
  - README.md
  - src/cli.ts
type: bug
ordinal: 528000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
A developer or agent running --project storefront-web sees STORE IDs but loses the project when copying the create command from help or the guides. Root examples also pair a child with the root task prefix. The README still describes the old three-tab terminal.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Scoped task command examples and guide links retain the selected child or root when run from a workspace.
- [x] #2 Workspace examples distinguish aggregate reads, child and root records, and the Groma selector. Single-project examples and workspace record moves keep their meaning.
- [x] #3 The board help and README describe current terminal navigation and linked architecture.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Extend the configured workspace CLI flow to exercise the edit and create examples, scoped guide links and root selection. Reproduce the missing project before changing output.
2. Render scoped command examples alongside configured IDs. Keep workspace actions and explicit selectors separate, and map Groma lookups to the matching checkout. Clarify the workspace overview and board entry points.
3. Follow the shipped guides in a copy of the nested playground, including both task links and file ownership, then check the build and terminal.

Remove the extra hard-coded statistics target and use the explicit source or destination in workspace record examples.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
In compiled help the last statistics example still switched from storefront-web to commerce, and promotion help named shop-fe even when given a different source. Keep workspace actions at the root and render the supplied selector in those examples.

The original edit example omitted --project api. Both help positions, root selection, nested name lookup, promotion help and guide navigation now pass. Followed the compiled create, edit, file lookup, Ctrl+G, resize, return and close flow in a copy of Orbit Cloud. STORE-5 was created only in Storefront Web and root stayed at one task. Checked a mount containing spaces with both tools, the nine tabs, project picker, single project commands and record scopes. Types, Biome, 94 focused tests, build, 6 compiled interactive tests and Code Hygiene passed.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Keep the chosen Backlog project in help and guide commands. Address the same Groma checkout by its path. Keep workspace moves relative to the workspace and show terminal navigation and linked architecture in help and the README.
<!-- SECTION:FINAL_SUMMARY:END -->
