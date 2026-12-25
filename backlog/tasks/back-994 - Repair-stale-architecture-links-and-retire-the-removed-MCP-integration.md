---
id: BACK-994
title: Repair stale architecture links and retire the removed MCP integration
status: Done
assignee:
  - '@codex'
created_date: '2026-12-14T20:41:29Z'
updated_date: '2026-12-14T21:01:53Z'
field_updated_at:
  status: '2026-12-14T21:01:53.206Z'
  content: '2026-12-14T21:01:53.206Z'
labels: []
dependencies: []
references:
  - groma/config.json
  - commands
  - core
  - milestones
  - statistics
  - web-server
  - kanban-board
  - task-details
  - ai-coding-agent
  - agent-instructions
  - configuration
  - dependencies
  - output-formats
  - project-setup
  - search
  - backlog-md
  - backlog-cli
modified_files:
  - groma/actors/ai-coding-agent.md
  - groma/config.json
  - groma/groups/backlog-cli-mcp.md
  - groma/project.md
  - >-
    groma/systems/backlog-md/containers/backlog-cli/components/agent-instructions.md
  - groma/systems/backlog-md/containers/backlog-cli/components/commands.md
  - groma/systems/backlog-md/containers/backlog-cli/components/configuration.md
  - groma/systems/backlog-md/containers/backlog-cli/components/core.md
  - groma/systems/backlog-md/containers/backlog-cli/components/dependencies.md
  - groma/systems/backlog-md/containers/backlog-cli/components/mcp-server.md
  - groma/systems/backlog-md/containers/backlog-cli/components/mcp-tools.md
  - groma/systems/backlog-md/containers/backlog-cli/components/milestones.md
  - groma/systems/backlog-md/containers/backlog-cli/components/output-formats.md
  - groma/systems/backlog-md/containers/backlog-cli/components/project-setup.md
  - groma/systems/backlog-md/containers/backlog-cli/components/search.md
  - groma/systems/backlog-md/containers/backlog-cli/components/statistics.md
  - groma/systems/backlog-md/containers/backlog-cli/components/web-server.md
  - groma/systems/backlog-md/containers/backlog-cli/container.md
  - groma/systems/backlog-md/containers/web-ui/components/kanban-board.md
  - groma/systems/backlog-md/containers/web-ui/components/task-details.md
  - groma/systems/backlog-md/system.md
  - package.json
type: bug
ordinal: 573000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The saved map points readers to missing files for statistics, milestones and browser tasks. It also suggests the former MCP server and config migration are still available. The pinned TypeScript worker stalled while reviewing this project.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The project uses the published TypeScript scanner 0.2.7 and the scanner completes on a clean checkout.
- [x] #2 The 18 broken relationships are resolved, with all eight current interactions linked to their present code.
- [x] #3 The saved map and its guidance no longer send people or agents to the retired MCP components.
- [x] #4 Unrelated new scanner records stay out of the change and a second scan preserves the repairs.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Check the original relationships against their callers and git history. Install the released scanner through Groma.
2. In an isolated checkout, run Groma to pair moved code with its existing owners, repoint live relationships and remove obsolete links and MCP guidance.
3. Keep only the relevant CLI changes. Verify the saved and rescanned map, its task flow and the remaining references.

4. Align the JSON pre-commit command with the existing Biome exclusion for Groma configuration, then verify both the generated config and an invalid project JSON example.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
AC 1. Installed @groma/scanner-typescript 0.2.7 through Groma in an isolated checkout. The first scan completed in 4.75 seconds. The scanner is pinned in the saved config.
AC 2 and 3. Verified all eight interactions in the saved graph with groma view. Statistics and milestone links now point to their current commands, loaders and handlers. The board and task reader link to the current card, details, sections and session. Removed ten retired relationships, the two MCP components, their group and the agent link. The map points agents at backlog agent-instructions. No MCP or removed migration references remain in the map.
AC 4. Replayed only the 21 affected Groma files into a clean checkout. Repeated scans left those files byte-for-byte identical. The initial 220 scanner additions included eight files now grouped with current owners. The other 212 new records are outside this change. The saved and rescanned graph have no stale relationships. Lint still reports unrelated possible duplicate logic. The embedded architecture and server tests passed (14), as did types and Biome.

The first commit check failed because lint-staged sent groma/config.json to Biome even though biome.json deliberately excludes the Groma folder. Restricted the no-match option to JSON. In an isolated checkout the hook accepted the Groma config and still failed on invalid project JSON. bun run check and a frozen install passed with no lockfile change.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Repaired the eight current interactions and removed ten retired links plus the obsolete MCP components and instructions. Verified the pinned 0.2.7 scanner, saved graph and repeated scans. The JSON hook now accepts the excluded Groma configuration and still checks ordinary JSON.
<!-- SECTION:FINAL_SUMMARY:END -->
