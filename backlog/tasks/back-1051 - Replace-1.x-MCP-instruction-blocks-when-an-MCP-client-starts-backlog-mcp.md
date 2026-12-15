---
id: BACK-1051
title: Replace 1.x MCP instruction blocks when an MCP client starts backlog mcp
status: To Do
assignee: []
created_date: '2026-12-15T22:23:47Z'
labels: []
dependencies:
  - BACK-999
  - BACK-1000
references:
  - src/cli.ts
  - src/agent-instructions.ts
type: bug
ordinal: 630000
workflow_history:
  - at: '2026-12-15T22:23:49Z'
    status: To Do
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
A project that 1.x set up for MCP may only ever run `backlog mcp`: agents start it, and nobody opens a Backlog UI or runs init there. Its AGENTS.md and CLAUDE.md keep the old MCP block, which points agents at tools that no longer exist, and BACK-1000 replaces that block only when a UI starts or init runs. The maintainer decided on 2026-12-15 that `backlog mcp` replaces the block when a client starts it, which reverses BACK-998's rule that `backlog mcp` reads and changes no project file. The running agent session keeps the old text; the next session reads the current instructions.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 When an MCP client starts `backlog mcp` in a project, the same instruction refresh as a UI start runs there, so a 1.x MCP block in AGENTS.md or CLAUDE.md becomes the current Backlog block.
- [ ] #2 `backlog mcp` still exits non-zero with the no-longer-supported message on standard error, and standard output stays empty.
- [ ] #3 When files were updated, standard error also names them on one line; when a file cannot be updated, one line names it and the reason.
- [ ] #4 A `--cwd <path>` option, as 1.x client configurations pass it, selects the project that is refreshed.
- [ ] #5 Outside a project nothing is written, and at a workspace root only the root's own files are refreshed, as at a UI start.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 bun run check:types passes when TypeScript touched
- [ ] #2 bun run check . passes when formatting/linting touched
- [ ] #3 bun test (or scoped test) passes
<!-- DOD:END -->
