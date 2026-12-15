---
id: BACK-999
title: >-
  Refresh older agent instructions when a Backlog UI opens instead of on every
  command
status: Done
assignee:
  - '@claude'
created_date: '2026-12-15T21:52:13Z'
updated_date: '2026-12-15T23:11:42Z'
field_updated_at:
  status: '2026-12-15T22:14:41.199Z'
  assignee: '2026-12-15T21:59:32.946Z'
  content: '2026-12-15T23:11:42.004Z'
labels: []
dependencies: []
references:
  - src/agent-instructions.ts
  - src/cli.ts
modified_files:
  - src/agent-instructions.ts
  - src/cli.ts
  - README.md
  - src/guidelines/human-instructions/overview.md
  - src/test/agent-instructions.test.ts
  - src/test/cli-init-create.test.ts
  - src/test/cli-browser-port.test.ts
  - src/test/tui-agent-instructions-refresh-pty.test.ts
  - scripts/run-tui-interactive-tests.sh
  - >-
    groma/systems/backlog-md/containers/backlog-cli/components/agent-instructions.md
type: enhancement
ordinal: 578000
workflow_history:
  - at: '2026-12-15T21:52:14Z'
    status: To Do
  - at: '2026-12-15T21:59:32Z'
    from: To Do
    status: In Progress
  - at: '2026-12-15T22:14:40Z'
    checked: {ac: [1, 2, 3, 4, 5, 6], dod: [1, 2, 3]}
  - at: '2026-12-15T22:14:41Z'
    from: In Progress
    status: Done
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
After a CLI upgrade, every Backlog command rewrites an older Backlog section in AGENTS.md and CLAUDE.md and says nothing. An agent that runs a read command finds tracked files changed in the middle of its task, and gains nothing because it read the file earlier. On a read-only checkout every command prints a stack trace. A person is present when the terminal UI or the web UI opens, so the refresh belongs there. `backlog init` keeps installing and updating the section as it does today.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Commands that print text, such as `backlog task list --plain`, `backlog agent-instructions` and `backlog --plain`, leave an older Backlog section in AGENTS.md and CLAUDE.md unchanged and print nothing about it.
- [x] #2 Opening the terminal UI with `backlog`, `backlog board` or `backlog overview`, or starting `backlog browser`, refreshes older and unversioned sections in the project or workspace root it starts in, by the same rules as before.
- [x] #3 When a file cannot be updated, one line names the file and the reason, no stack trace is printed, and the UI opens.
- [x] #4 When a file was updated, one line on the launching terminal names it.
- [x] #5 `backlog init` creates and updates the section exactly as before.
- [x] #6 README and `backlog instructions overview` describe the new moment and still explain that removing the section opts out until the next `backlog init`.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. src/agent-instructions.ts: refreshAgentInstructions(projectRoot) stays a plain core function. It prints nothing and returns the updated file paths and the failed files with their error message. Same block rules as before.
2. src/cli.ts: remove the refresh from the bare-run entry and from the preAction hook. Add one helper that runs the refresh for a root and prints one line naming the updated files (stdout) and one line per failed file (stderr, message only, no stack). Call it right before the UI opens: bare `backlog` in its terminal-UI branch, `backlog board` and `backlog overview` when both streams are terminals, `backlog browser` before the server starts for a project or workspace root. Root is the project or workspace the command starts in, as the hook used. Rewrite the skipsProjectLookup comment.
3. README.md and src/guidelines/human-instructions/overview.md: name the new moment, keep the opt-out sentence.
4. Tests: move the block rules test to a direct refreshAgentInstructions test; CLI regression that text commands leave older blocks untouched and silent, and that `backlog browser --no-open` refreshes, prints the notice, and reports an unwritable file in one line while the server still starts; one PTY case for the terminal UI start; fix the BACK-998 test comment.
5. Checks: types, biome, focused tests, full suite, PTY suite; codehygiene on changed lines.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Moved the refresh out of the bare-run entry and the preAction hook. A helper in src/cli.ts (refreshAgentInstructionsBeforeUi) runs it right before the UI opens: bare `backlog` in its terminal-UI branch, `backlog board` and `backlog overview` when stdin and stdout are terminals, `backlog browser` before the server starts for a project or workspace (not in an uninitialized folder). The root is the project or workspace the command starts in, found the same way the hook found it, so a workspace root refreshes only its own files and `--project api` refreshes api.
refreshAgentInstructions stays a plain core function: it prints nothing and returns the updated paths and the failed files with the error message, so later tasks can call it at other moments.
Choices: file names are shown relative to the current directory (AGENTS.md at a project root, api/AGENTS.md with --project api, ../AGENTS.md from a subdirectory). The updated line goes to stdout, each failure line to stderr with the error message only. resolveBrowserTarget now takes the context the browser action already looked up.
Tests: rules moved from the CLI test to a direct refreshAgentInstructions test; CLI regression for text commands; browser start test with an unreadable CLAUDE.md; PTY test for backlog, backlog board and backlog overview, registered in scripts/run-tui-interactive-tests.sh. All new tests fail on main.
Manual (tmux, scratch copies): bare backlog, board, overview in a project; read-only AGENTS.md prints one EACCES line and the board opens; workspace root refreshes the root only; --project api board refreshes api/AGENTS.md only; interactive task list and non-TTY board/overview change nothing; init still prints Updated: AGENTS.md, CLAUDE.md.

Review follow-up: updated the Groma overview of agent-instructions through groma edit so it names the UI start instead of every startup.

Rebased onto BACK-1000 (0e1708d1): refreshAgentInstructions keeps BACK-1000's rules, so a UI start also turns a 1.x MCP block into the current Backlog block, keeps each file's line endings, and lists that file in the 'Updated Backlog instructions' line. The refresh-rules test now uses the shared currentBlock fixture next to BACK-1000's MCP tests.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Older Backlog sections in AGENTS.md and CLAUDE.md are now refreshed only when a person opens a Backlog UI: bare `backlog` in a terminal, `backlog board`, `backlog overview` (when stdin and stdout are terminals) and `backlog browser`. Commands that print text, including read commands, no longer change these files or print anything about them. The launching terminal gets one line naming the updated files, and one line per file that could not be updated (error message, no stack trace); the UI still opens. A workspace root refreshes only its own files, as before. `backlog init` is unchanged. README and `backlog instructions overview` name the new moment and keep the opt-out.

Verification: new tests (all fail on main) in agent-instructions.test.ts, cli-init-create.test.ts, cli-browser-port.test.ts and tui-agent-instructions-refresh-pty.test.ts pass; bun run check:types and bun run check . pass; full bun run test 1892 pass, 13 skip, 3 fail (the known Node v24 update-nix failures on this Mac); interactive PTY script 12 pass. Manual tmux checks in scratch copies covered projects, a read-only AGENTS.md, a workspace root and --project.

Limits: a repository where only agents run Backlog keeps an older block until someone opens a UI or runs backlog init. Windows console behaviour of the line after the terminal UI quits was not checked.
<!-- SECTION:FINAL_SUMMARY:END -->
