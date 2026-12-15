---
id: BACK-1000
title: Replace 1.x MCP instruction blocks with the current Backlog instructions
status: To Do
assignee: []
created_date: '2026-12-15T21:52:14Z'
labels: []
dependencies: []
references:
  - src/agent-instructions.ts
type: bug
ordinal: 579000
workflow_history:
  - at: '2026-12-15T21:52:15Z'
    status: To Do
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Projects set up for MCP with Backlog.md 1.x have a managed MCP block in AGENTS.md, CLAUDE.md or both. Backlog 2.0 removed the MCP server, but the block stays and still tells agents they must read `backlog://workflow/overview`, which no longer exists. The instruction refresh ignores the block, and running `backlog init` again adds the 2.0 block below it, so agents get two contradicting sets of instructions. 1.57.4 removed the MCP block when it wrote the CLI block. Owners who upgrade the binary should get working instructions without editing files by hand.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 When Backlog refreshes the instruction files of a project, a 1.x MCP block in AGENTS.md or CLAUDE.md is replaced in place by the current Backlog block.
- [ ] #2 Running `backlog init` again in such a project leaves each of those files with exactly one Backlog block and no MCP block, and reports the file as updated.
- [ ] #3 Text outside the block, the file's line endings and another product's block are unchanged, and the refresh creates no instruction file.
- [ ] #4 An MCP start marker without its end marker, and marker names quoted inside a sentence, are left alone.
- [ ] #5 A file that holds both an MCP block and a Backlog block ends with only the current Backlog block.
- [ ] #6 A second run changes nothing.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 bun run check:types passes when TypeScript touched
- [ ] #2 bun run check . passes when formatting/linting touched
- [ ] #3 bun test (or scoped test) passes
<!-- DOD:END -->
