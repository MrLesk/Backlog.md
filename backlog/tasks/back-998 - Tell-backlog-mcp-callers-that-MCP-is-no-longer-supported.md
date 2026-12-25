---
id: BACK-998
title: Tell backlog mcp callers that MCP is no longer supported
status: Done
assignee:
  - '@claude'
created_date: '2026-12-14T22:51:24Z'
updated_date: '2026-12-14T23:09:02Z'
field_updated_at:
  status: '2026-12-14T23:09:02.169Z'
  content: '2026-12-14T23:09:02.169Z'
labels: []
dependencies: []
references:
  - src/cli.ts
modified_files:
  - src/cli.ts
  - src/test/cli-init-create.test.ts
type: enhancement
ordinal: 577000
workflow_history:
  - at: '2026-12-14T22:51:25Z'
    status: To Do
  - at: '2026-12-14T22:54:32Z'
    from: To Do
    status: In Progress
  - at: '2026-12-14T23:09:02Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3, 4, 5], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Backlog removed its MCP server in BACK-895, but projects set up with 1.x still have it registered in the agent client, usually at user level. The client runs `backlog mcp start` at the start of every agent session and only gets `error: unknown command 'mcp'`. Neither the person reading the client log nor the agent learns that MCP is gone or what replaces it. Upgrading the old MCP instruction block in AGENTS.md and CLAUDE.md is separate work and out of scope here.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Any `backlog mcp` invocation, including `backlog mcp start --debug --cwd <path>`, exits non-zero and says on standard error that the MCP server is no longer supported and that agents now use the CLI, starting with `backlog agent-instructions`
- [x] #2 The message tells the person to remove the Backlog MCP server entry from their agent client
- [x] #3 Standard output stays empty, so an MCP client does not read text as protocol messages
- [x] #4 The result is the same inside a project, at a workspace root and outside any project, and no project file is read or changed
- [x] #5 `mcp` stays out of `backlog --help` and shell completion
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Register a hidden top-level `mcp` command in src/cli.ts that follows the existing `task complete` removal notice: it accepts any arguments and options, has no help page, prints the notice on standard error and exits 1.
2. Exempt it from the two startup hooks through one named check shared with `init`, so it never resolves a project, never asks for --project at a workspace root and never refreshes AGENTS.md.
3. Add one CLI test beside the startup refresh test in src/test/cli-init-create.test.ts: a project with an older instruction block, a workspace root, a folder outside any project and an invalid BACKLOG_CWD each get only the notice, exit 1, an empty standard output and an unchanged AGENTS.md; `backlog --help` does not list `mcp`.
4. Verify with types, Biome, the focused test file and the full suite, then run codehygiene on the changed lines.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Added a hidden top-level `mcp` entry in src/cli.ts that follows the `task complete` removal notice, and one check, `skipsProjectLookup`, that both startup hooks use for `init` and `mcp`. Without that exemption the entry asked for --project at a workspace root, failed on a BACKLOG_CWD that names a missing folder, and refreshed AGENTS.md inside a project.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Every `backlog mcp ...` call now prints a two-line notice on standard error and exits 1: the MCP server is no longer supported, agents use the CLI starting with `backlog agent-instructions`, and the server entry should be removed from the agent client. The entry is hidden from help and completion and skips both startup hooks, so the answer is the same in a project, at a workspace root, outside any project and with an invalid BACKLOG_CWD, and AGENTS.md is never refreshed. Evidence: one CLI test in src/test/cli-init-create.test.ts, which fails without the entry and fails when the hook exemption is removed; types and Biome pass; the full suite passes except three tests in scripts/update-nix.test.cjs that need Node 26.12.1 and do not touch this change; a compiled binary given an MCP initialize request on standard input printed only the notice and exited 1. Limits: `backlog help mcp` prints a one-line usage instead of the notice, as the `task complete` notice does. Old MCP instruction blocks in AGENTS.md and CLAUDE.md are untouched.
<!-- SECTION:FINAL_SUMMARY:END -->
