---
id: BACK-853
title: Route workspace commands to the selected project
status: Done
assignee:
  - '@codex'
created_date: '2026-11-30T21:15:00Z'
updated_date: '2026-11-30T21:33:00Z'
labels: []
dependencies: []
references:
  - src/commands/workspace.ts
  - src/mcp/server.ts
  - src/utils/find-backlog-root.ts
  - src/cli.ts
modified_files:
  - src/utils/find-backlog-root.ts
  - src/core/workspace.ts
  - src/cli.ts
  - src/ui/root-entry.ts
  - src/commands/workspace.ts
  - src/guidelines/cli-instructions/overview.md
  - src/guidelines/cli-instructions/workspace.md
  - src/commands/instructions.ts
  - src/guidelines/cli-agent-nudge.md
  - src/mcp/tools/workspace/index.ts
  - src/mcp/server.ts
  - src/commands/mcp.ts
  - src/mcp/validation/validators.ts
  - src/test/workspace-list.test.ts
  - src/test/mcp-workspace-root.test.ts
  - src/test/cli-browser-port.test.ts
  - CLI-INSTRUCTIONS.md
  - src/mcp/README.md
  - src/commands/help-schema.ts
  - src/file-system/workspace-location.ts
ordinal: 446000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
An agent or person starting in a workspace must be able to choose a project without risking a command going to the wrong project.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Project folder entry remains project-only. A workspace entry identifies projects from the workspace config, including external paths, and fails safely on ambiguous targets.
- [x] #2 CLI and MCP route project actions to their owning Core; human and agent instructions distinguish only project and workspace entry points.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Resolve the nearest Backlog project or workspace at entry. Route selected project commands by the exact workspace key and keep standalone commands and task metadata filters intact.
2. Provide a workspace-specific overview and reuse neutral instruction installers. Project starts always use the ordinary project overview.
3. Register workspace-only MCP project discovery and request-scoped dispatch. Reject ambiguous client roots and keep project servers independent.
4. Verify overlapping task IDs with isolated project, workspace and MCP fixtures, then run types, Biome and affected tests.

5. Recheck client roots changed during discovery and make an expressly selected custom workspace manifest discoverable after agent setup.
<!-- SECTION:PLAN:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Workspace entry lists explicitly configured checkouts and uses the selected project key for CLI, terminal and MCP project commands. Project entry loads only project guidance. A custom manifest selected during agent setup is discoverable in its own folder. MCP rejects ambiguous editor roots, finishes active calls on their owning project and rechecks roots changed during discovery. Verified overlapping task IDs, nested and external checkouts, concurrent writes and real terminal instruction installation. An independent reviewer reproduced both startup and delayed-response failures and verified the fixes. All 128 focused tests, type checking and Biome passed.
<!-- SECTION:FINAL_SUMMARY:END -->
