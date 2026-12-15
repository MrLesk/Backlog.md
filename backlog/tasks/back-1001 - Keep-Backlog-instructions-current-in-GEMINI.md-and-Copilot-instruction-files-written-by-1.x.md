---
id: BACK-1001
title: >-
  Keep Backlog instructions current in GEMINI.md and Copilot instruction files
  written by 1.x
status: To Do
assignee: []
created_date: '2026-12-15T21:52:15Z'
labels: []
dependencies:
  - BACK-999
references:
  - src/agent-instructions.ts
  - src/core/init.ts
type: bug
ordinal: 580000
workflow_history:
  - at: '2026-12-15T21:52:16Z'
    status: To Do
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Backlog.md 1.x could write its managed block into GEMINI.md and `.github/copilot-instructions.md`. Backlog 2.0 writes only AGENTS.md and CLAUDE.md, so a block in the other two files is never updated again. An old CLI block there sends agents to `backlog instructions overview`, which now prints the guide for people, and an old MCP block points at a server that no longer exists. Agents that read those files keep following instructions the installed binary no longer honours. New projects are not affected.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A Backlog block that already exists in GEMINI.md or `.github/copilot-instructions.md`, CLI or MCP, is brought to the current block at the same moments as the block in AGENTS.md and CLAUDE.md, including `backlog init`.
- [ ] #2 Neither file is created, and no block is added to a file that has none.
- [ ] #3 Text outside the block is unchanged and a current block is not rewritten.
- [ ] #4 `backlog init` in a new project still writes only AGENTS.md, plus CLAUDE.md when it exists, and its summary names every instruction file it changed.
- [ ] #5 The human overview guide and the README name the files Backlog keeps current.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 bun run check:types passes when TypeScript touched
- [ ] #2 bun run check . passes when formatting/linting touched
- [ ] #3 bun test (or scoped test) passes
<!-- DOD:END -->
