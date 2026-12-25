---
id: BACK-1095
title: Update agent instruction files only on backlog init
status: Done
assignee:
  - '@codex'
created_date: '2026-12-20T18:37:49Z'
updated_date: '2026-12-20T18:51:05Z'
field_updated_at:
  status: '2026-12-20T18:51:05.890Z'
  content: '2026-12-20T18:51:05.890Z'
labels: []
dependencies: []
references:
  - https://github.com/MrLesk/Backlog.md/issues/1348
  - src/agent-instructions.ts
  - src/core/upgrade-v1.ts
  - src/cli.ts
  - src/core/init.ts
modified_files:
  - CLI-INSTRUCTIONS.md
  - MIGRATING-TO-2.0.md
  - README.md
  - src/agent-instructions.ts
  - src/cli.ts
  - src/constants/index.ts
  - src/core/backlog.ts
  - src/core/init.ts
  - src/core/upgrade-v1.ts
  - src/file-system/config-serialization.ts
  - src/file-system/operations.ts
  - src/guidelines/human-instructions/overview.md
  - src/server/project.ts
  - src/test/agent-instructions.test.ts
  - src/test/cli-browser-port.test.ts
  - src/test/cli-init-create.test.ts
  - src/test/cli-upgrade-v1.test.ts
  - src/test/server-init.test.ts
  - src/test/server-workspace.test.ts
  - src/test/test-utils.ts
  - src/test/tui-agent-instructions-refresh-pty.test.ts
  - src/test/workspace-list.test.ts
  - src/types/index.ts
  - src/web/lib/api.ts
type: bug
ordinal: 673000
workflow_history:
  - at: '2026-12-20T18:37:51Z'
    status: To Do
  - at: '2026-12-20T18:38:06Z'
    from: To Do
    status: In Progress
  - at: '2026-12-20T18:51:05Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3, 4], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Backlog 2.0.0 treats a missing AGENTS.md block as an unfinished project upgrade. A routine command can restore a block that conflicts with the team’s own rules. Projects should control when Backlog adds instructions.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Only backlog init creates or updates the Backlog block in AGENTS.md and an existing CLAUDE.md, preserving other content.
- [x] #2 Commands, browser and terminal startup and the retired MCP command leave absent, old and edited instruction files alone.
- [x] #3 Existing data upgrades, retries and finished task protection remain independent of agent files.
- [x] #4 The migration guide and CLI guidance explain how to run backlog init after upgrading.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Reproduce issue #1348 with published 2.0.0 and cover command, web, terminal and init behavior.
2. Separate one-time project data migration and protection for completed history from instruction files. Keep writes in CLI init.
3. Update the migration and CLI guides. Verify the upgrade and init with real files, then check CI and release 2.0.1 before updating the 2.0.0 release notes.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Reproduced #1348 with published 2.0.0. Six regression checks failed before the change. Verified CLI and MCP upgrades from 1.57.4 with both config locations and interactive init twice. The team and Groma instructions survived and the second init left both files unchanged. Ten concurrent task creates produced consecutive IDs without changing either instruction file. Type checks, Biome, 2,054 suite tests, 13 interactive terminal tests and the compiled CLI smoke checks passed. Verified that the upgrade message also reports a config change after moving an archived task.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Only backlog init installs Backlog instructions. The data upgrade saves its version in the project config after converting records or initializing the project. Commands leave an unmarked project unchanged when there is nothing to convert and check again on the next run. The upgrade guide now explains how to update agent instructions after migration or keep custom rules.
<!-- SECTION:FINAL_SUMMARY:END -->
