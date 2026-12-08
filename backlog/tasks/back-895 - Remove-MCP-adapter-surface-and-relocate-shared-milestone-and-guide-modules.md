---
id: BACK-895
title: Remove MCP adapter surface and relocate shared milestone and guide modules
status: Done
assignee:
  - '@antigravity'
created_date: '2026-12-08T17:56:54Z'
updated_date: '2026-12-08T18:44:18Z'
labels: []
dependencies: []
references:
  - src/core/milestones.ts
  - src/guidelines/cli-instructions/index.ts
  - src/cli.ts
  - src/server/project.ts
  - package.json
modified_files:
  - ADVANCED-CONFIG.md
priority: high
type: chore
ordinal: 475000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Backlog 2.0 standardizes on the canonical CLI and agent-instructions workflow, making the local stdio MCP server, its duplicated workflow guides, and its 25+ tool schemas redundant maintenance and token overhead across every feature. CLI and Web currently import MilestoneHandlers and workflow guide definitions from src/mcp, which inverts domain ownership.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 MilestoneHandlers and milestone validation errors live in src/core/milestones.ts, and CLI workflow guide definitions live in src/guidelines/cli-instructions/index.ts with no non-MCP imports from src/mcp
- [x] #2 src/mcp, src/commands/mcp.ts, src/guidelines/mcp, src/utils/mcp-client-setup.ts, MCP shell completions, MCP tests, the mcp npm script, and @modelcontextprotocol/sdk (plus unused install and @types/react-router-dom packages) are removed
- [x] #3 MANIFESTO.md, AGENTS.md, and README.md reflect the removal of the MCP surface
- [x] #4 Typecheck, Biome check, and milestone/CLI tests pass
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Move MilestoneHandlers, milestone resolution helpers, and BacklogToolError/MilestoneError into src/core/milestones.ts and update CLI and Web server imports.
2. Move CLI workflow guide definitions into src/guidelines/cli-instructions/index.ts and update instructions.ts and root-entry.ts.
3. Remove src/mcp, src/commands/mcp.ts, src/guidelines/mcp, src/utils/mcp-client-setup.ts, MCP completions, MCP tests, and unused npm dependencies.
4. Update MANIFESTO.md, AGENTS.md, and README.md, and verify typecheck, Biome, and milestone/CLI tests.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Relocated MilestoneHandlers and MilestoneOperationError into src/core/milestones.ts and CLI workflow guide definitions into src/guidelines/cli-instructions/index.ts. Removed src/mcp, src/commands/mcp.ts, src/guidelines/mcp, src/utils/mcp-client-setup.ts, MCP tests, @modelcontextprotocol/sdk, install, and @types/react-router-dom, and updated MANIFESTO.md, AGENTS.md, README.md, CLI-INSTRUCTIONS.md, and ADVANCED-CONFIG.md. Verified with check:types, Biome check, cli-milestone-management.test.ts, and 16 cross-surface test suites.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Removed the local stdio MCP server surface, MCP guidelines, client setup, MCP tests, and @modelcontextprotocol/sdk (along with unused install and @types/react-router-dom dependencies), while relocating shared MilestoneHandlers into src/core/milestones.ts and CLI workflow guide definitions into src/guidelines/cli-instructions/index.ts. Updated product docs and verified typecheck, Biome, and milestone/cross-surface tests.
<!-- SECTION:FINAL_SUMMARY:END -->
