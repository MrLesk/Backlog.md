---
id: BACK-1051
title: Replace 1.x MCP instruction blocks when an MCP client starts backlog mcp
status: Done
assignee:
  - '@claude'
created_date: '2026-12-15T22:23:47Z'
updated_date: '2026-12-16T00:11:56Z'
field_updated_at:
  status: '2026-12-15T23:58:47.774Z'
  assignee: '2026-12-15T23:46:11.950Z'
  content: '2026-12-16T00:11:56.442Z'
labels: []
dependencies:
  - BACK-999
  - BACK-1000
references:
  - src/cli.ts
  - src/agent-instructions.ts
modified_files:
  - src/test/cli-init-create.test.ts
  - src/cli.ts
  - src/agent-instructions.ts
  - >-
    groma/systems/backlog-md/containers/backlog-cli/components/agent-instructions.md
  - src/test/cli-browser-port.test.ts
  - README.md
  - src/guidelines/human-instructions/overview.md
type: bug
ordinal: 630000
workflow_history:
  - at: '2026-12-15T22:23:49Z'
    status: To Do
  - at: '2026-12-15T23:46:11Z'
    from: To Do
    status: In Progress
  - at: '2026-12-15T23:58:47Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3, 4, 5], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
A project that 1.x set up for MCP may only ever run `backlog mcp`: agents start it, and nobody opens a Backlog UI or runs init there. Its AGENTS.md and CLAUDE.md keep the old MCP block, which points agents at tools that no longer exist, and BACK-1000 replaces that block only when a UI starts or init runs. The maintainer decided on 2026-12-15 that `backlog mcp` replaces the block when a client starts it, which reverses BACK-998's rule that `backlog mcp` reads and changes no project file. The running agent session keeps the old text; the next session reads the current instructions.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 When an MCP client starts `backlog mcp` in a project, the same instruction refresh as a UI start runs there, so a 1.x MCP block in AGENTS.md or CLAUDE.md becomes the current Backlog block.
- [x] #2 `backlog mcp` still exits non-zero with the no-longer-supported message on standard error, and standard output stays empty.
- [x] #3 When files were updated, standard error also names them on one line; when a file cannot be updated, one line names it and the reason.
- [x] #4 A `--cwd <path>` option, as 1.x client configurations pass it, selects the project that is refreshed.
- [x] #5 Outside a project nothing is written, and at a workspace root only the root's own files are refreshed, as at a UI start.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. 1.x launch path (git show v1.57.4:src/commands/mcp.ts, README): clients run `backlog mcp start` in their working directory; the project folder could be pinned with BACKLOG_CWD or `mcp start --cwd <path>` (--cwd overrides BACKLOG_CWD); 1.x walked up from that folder to the project. MCP roots need the protocol and are out of reach.
2. src/cli.ts: the `mcp` entry gets a `--cwd <path>` option. After the unchanged notice it finds the project the 1.x way (resolveRuntimeCwd with the option, then findBacklogContext) and runs the same refresh and report as a UI start. A missing folder or no project means nothing to refresh and no new line. It still skips both startup hooks, so a workspace root never asks for --project and only the root's own files are refreshed.
3. src/cli.ts: generalize refreshAgentInstructionsBeforeUi into one reporter that takes where the "Updated" line goes: standard output for a UI, standard error for `backlog mcp`, whose standard output belongs to the MCP client. Failure lines stay on standard error. No second copy of the block rules: the entry calls refreshAgentInstructions, which already runs BACK-1000's replaceRetiredMcpBlocks.
4. src/agent-instructions.ts: a short module comment that this file owns every block rule and callers use addAgentInstructions or refreshAgentInstructions.
5. Tests in src/test/cli-init-create.test.ts with temporary folders: adjust the BACK-998 test (the project now refreshes), add a flow test for a 1.x MCP block (CRLF file, start from a project subfolder, BACKLOG_CWD, --cwd, an unwritable file, workspace root, outside a project, second run unchanged).
6. Update the Groma overview of agent-instructions through the groma CLI; checks, codehygiene, commit.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
1.x launch path (git show v1.57.4:src/commands/mcp.ts and README): clients ran `backlog mcp start` in their own folder; a configuration could pin the project with BACKLOG_CWD or `mcp start --cwd <path>` (--cwd wins); 1.x then walked up to the project. When not pinned, 1.x (1.48.0 and later) also followed the client's MCP roots, which need the MCP protocol.
`backlog mcp` keeps skipping both startup hooks and finds its project itself with the folder lookup 1.x did before asking for roots: resolveRuntimeCwd({ cwd }), then findBacklogContext. A --cwd or BACKLOG_CWD that does not name an existing folder means no project: nothing is refreshed and nothing new is printed.
The refresh is the existing refreshAgentInstructions (BACK-1000 replacement inside), reported by one reporter shared with the UI start: refreshAgentInstructionsBeforeUi became refreshAgentInstructionsAndReport(root, printUpdated). A UI passes console.log, `backlog mcp` passes console.error. Failure lines stay on standard error.
The reporter names a file by a short path when it lies inside the working folder, and by its absolute path when the relative path starts with `..` or the working folder is the filesystem root (where some MCP clients start servers). This also applies at a UI start from a project subfolder, so the BACK-999 browser test now expects absolute paths; UI starts at the project root, and `--project api` from a workspace root, keep short paths.
README and the human overview guide name `backlog mcp` as the third refresh moment, for a client still set up for the removed 1.x MCP server.
Known limits: a client that starts the server outside the project and relies on MCP roots alone gets no refresh at `backlog mcp`; such projects are refreshed when someone opens a Backlog UI. `mcp start --cwd` with no value gets Commander's "argument missing" error (exit 1, standard error) instead of the notice; 1.x rejected that input with the same message. Not verified: which folder Claude Code, Codex, Gemini CLI or Kiro use as the working directory of a stdio server.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
`backlog mcp`, which agent clients set up by Backlog.md 1.x still start at every session, now runs the instruction refresh that a UI start runs, so a 1.x MCP block in AGENTS.md or CLAUDE.md becomes the current Backlog block. The next agent session reads the CLI instructions.

The project is found with the folder lookup 1.x did before asking for MCP roots: `--cwd <path>`, else BACKLOG_CWD, else the client's folder, walking up to the project or workspace root. The notice, exit code 1 and empty standard output are unchanged; standard error gains one line naming updated files and one line per file that could not be updated. Files outside the working folder, or seen from the filesystem root, are named by absolute path. Outside a project, or with a --cwd or BACKLOG_CWD that is not an existing folder, nothing is written and nothing new is printed. A workspace root refreshes only its own files. README and the human overview guide mention the new moment.

No second copy of the block rules: the entry calls refreshAgentInstructions through the reporter the UI start uses. src/agent-instructions.ts states that it alone owns marker rules.

Tests (src/test/cli-init-create.test.ts, temporary folders): blocks replaced in place from a project subfolder, second start unchanged; BACKLOG_CWD from the filesystem root and --cwd from another folder; workspace root with an unwritable CLAUDE.md; outside a project and missing folders; the BACK-998 notice test kept. Line endings stay covered by agent-instructions.test.ts. Checks: check:types, check, focused files, interactive TUI refresh test, full suite (only the 3 known update-nix failures).

Limits: a client relying on MCP roots alone, started outside the project, gets no refresh here; `mcp start --cwd` without a value gets Commander's error instead of the notice, as in 1.x.
<!-- SECTION:FINAL_SUMMARY:END -->
