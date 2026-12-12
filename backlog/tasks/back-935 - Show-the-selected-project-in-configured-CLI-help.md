---
id: BACK-935
title: Show the selected project in configured CLI help
status: Done
assignee:
  - '@codex'
created_date: '2026-12-12T01:02:23Z'
updated_date: '2026-12-12T01:03:12Z'
labels: []
dependencies: []
references:
  - src/cli.ts
  - src/commands/help-schema.ts
modified_files:
  - src/test/workspace-list.test.ts
  - src/cli.ts
type: bug
ordinal: 515000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
From a workspace, --project on task help still shows root task IDs and workflow choices. The shipped agent guide uses the selected project. Copying an example from help can point to the wrong task.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Help with --project on either side of the command uses the selected project prefix and configured status options.
- [x] #2 Root targeting and aggregate reads keep their current behavior. Document and decision promotion and demotion stay relative to the workspace.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Reproduce the mismatch with differently configured projects in the workspace CLI flow.
2. Select the target before Commander generates subcommand help. Preserve workspace record moves and action checks.
3. Exercise help in a nested project and compare the agent example. Run workspace, record move and CLI tests on a clean build.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Reproduced root IDs in a nested project and a failing CLI test for the child prefix. The test now passes for both --project positions and custom statuses. Verified the compiled help for a workspace root, parent and leaf against scoped agent instructions. All 24 focused tests passed, including document and decision moves, aggregation and root entry. Types, Biome, build, flow review and Code Hygiene passed.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Select the workspace project before rendering CLI help so examples and choices use the same project as actions. Keep project-to-workspace record moves in the workspace.
<!-- SECTION:FINAL_SUMMARY:END -->
