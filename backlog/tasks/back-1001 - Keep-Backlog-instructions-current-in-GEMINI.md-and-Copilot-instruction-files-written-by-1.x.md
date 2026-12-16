---
id: BACK-1001
title: >-
  Keep Backlog instructions current in GEMINI.md and Copilot instruction files
  written by 1.x
status: Done
assignee:
  - '@claude'
created_date: '2026-12-15T21:52:15Z'
updated_date: '2026-12-16T01:18:50Z'
field_updated_at:
  status: '2026-12-16T00:53:54.443Z'
  assignee: '2026-12-16T00:43:15.690Z'
  content: '2026-12-16T01:18:50.339Z'
labels: []
dependencies:
  - BACK-999
references:
  - src/agent-instructions.ts
  - src/core/init.ts
modified_files:
  - src/agent-instructions.ts
  - src/cli.ts
  - README.md
  - src/guidelines/human-instructions/overview.md
  - CLI-INSTRUCTIONS.md
  - src/test/agent-instructions.test.ts
  - src/test/cli-init-create.test.ts
type: bug
ordinal: 580000
workflow_history:
  - at: '2026-12-15T21:52:16Z'
    status: To Do
  - at: '2026-12-16T00:43:15Z'
    from: To Do
    status: In Progress
  - at: '2026-12-16T00:53:54Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3, 4, 5], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Backlog.md 1.x could write its managed block into GEMINI.md and `.github/copilot-instructions.md`. Backlog 2.0 writes only AGENTS.md and CLAUDE.md, so a block in the other two files is never updated again. An old CLI block there sends agents to `backlog instructions overview`, which now prints the guide for people, and an old MCP block points at a server that no longer exists. Agents that read those files keep following instructions the installed binary no longer honours. New projects are not affected.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 A Backlog block that already exists in GEMINI.md or `.github/copilot-instructions.md`, CLI or MCP, is brought to the current block at the same moments as the block in AGENTS.md and CLAUDE.md, including `backlog init`.
- [x] #2 Neither file is created, and no block is added to a file that has none.
- [x] #3 Text outside the block is unchanged and a current block is not rewritten.
- [x] #4 `backlog init` in a new project still writes only AGENTS.md, plus CLAUDE.md when it exists, and its summary names every instruction file it changed.
- [x] #5 The human overview guide and the README name the files Backlog keeps current.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. In src/agent-instructions.ts, name GEMINI.md and .github/copilot-instructions.md as update-only instruction files: Backlog.md 1.x could write its block there, 2.0 keeps an existing block current but never creates the file or adds a block.
2. Move the per-file refresh (1.x MCP block replacement plus the versioned Backlog block refresh) into one helper. refreshAgentInstructions (UI start and backlog mcp) runs it over the init files plus the update-only files; addAgentInstructions (backlog init, CLI and web) runs it over the update-only files after its merge, reports changed ones as updated and includes them in the init auto-commit. No second copy of the block rules.
3. Keep the result type of the init files narrow so no caller can make init create GEMINI.md; widen only the reported file name.
4. Update comments in src/cli.ts that name only AGENTS.md and CLAUDE.md, the README, the human overview guide and CLI-INSTRUCTIONS.md to name the files Backlog keeps current.
5. Tests in temporary folders: function-level refresh and init cases in src/test/agent-instructions.test.ts (CLI and MCP blocks, CRLF, text outside the block, current block not rewritten, no file created, no block added), and one backlog init CLI case that checks the summary names the changed files.
6. Checks: types, Biome, focused tests, full suite, codehygiene.

7. Review round: keep update-only files out of init's auto-commit, make an update-only file that cannot be updated a warning in init as at a UI start (one refresh helper for both), add the GEMINI.md and Copilot file to the init help, and say removal opts out for good in those files.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Implemented in src/agent-instructions.ts: UPDATE_ONLY_INSTRUCTION_FILES (GEMINI.md, .github/copilot-instructions.md) and refreshBlocksInFile, the one per-file refresh (1.x MCP replacement, then the versioned Backlog block refresh). refreshAgentInstructions (UI start, backlog mcp) runs it over the init files plus the update-only files; addAgentInstructions (backlog init, CLI and web setup) runs it over the update-only files after its merge, reports changed ones as updated and adds them to the init auto-commit. The files parameter of addAgentInstructions stays AGENTS.md | CLAUDE.md, so no caller can make init create GEMINI.md.
Choices: update-only files follow the refresh rule at init too (older, unversioned or MCP blocks are replaced; a current, newer or locally edited current block is kept), as AC #3 asks. A missing folder on the path (ENOTDIR, e.g. a .github file) counts as a missing file. Any other read or write error on an update-only file is reported by the UI and mcp refresh and fails backlog init with the file error, as an unwritable AGENTS.md already does.
End to end in scratch copies of a genuine 1.51.0 project: init printed Updated: AGENTS.md, CLAUDE.md, GEMINI.md, .github/copilot-instructions.md and kept the team text; a second init printed Unchanged: AGENTS.md, CLAUDE.md; backlog browser printed Updated Backlog instructions with all four files; backlog mcp start on an MCP project printed AGENTS.md, CLAUDE.md, GEMINI.md on stderr with empty stdout.

Review round (cold review of b408fccc and the maintainer's decision on errors):
- Init no longer commits update-only files. With auto_commit, an ignored (gitignore or core.excludesFile), untracked or outside-linked GEMINI.md, or a .github linked outside the repository, made init fail in git add or commit an untracked file. Now init refreshes them after its commit and names them under Updated:, like a UI start and backlog mcp.
- An update-only file that cannot be read or written is a warning in init (CLI and web setup), in the refresh's wording, and init finishes and commits AGENTS.md. An unwritable AGENTS.md still fails init.
- refreshFiles(projectRoot, fileNames) is the one loop for every moment: refreshAgentInstructions passes the init files plus UPDATE_ONLY_INSTRUCTION_FILES, init passes UPDATE_ONLY_INSTRUCTION_FILES. refreshFailureWarning is the one warning line, used by init and by the UI and mcp reporter in src/cli.ts. The doc of UPDATE_ONLY_INSTRUCTION_FILES lists the rules: never created, no block added, failures are warnings, never committed by init.
- AgentInstructionWriteResult.fileName is now the path relative to the project root (string), so init names an update-only file from the refresh result.
- backlog init --help names GEMINI.md and the Copilot file. README and the overview guide say removal opts out for good in those files.
- Tests: the GEMINI.md init test now runs with auto_commit and an ignored GEMINI.md (updated, named, not committed); a new test makes GEMINI.md read-only (exit 0, warning, AGENTS.md committed, GEMINI.md unchanged). Both failed on the previous head (git add of an ignored path; EACCES failed init) and pass now.
- End to end on copies of the 1.51 project with auto_commit: ignored, core.excludesFile, untracked, GEMINI.md linked outside, .github linked outside and read-only GEMINI.md all exit 0; the commit holds AGENTS.md and CLAUDE.md only. Web setup with a read-only GEMINI.md returned success and the server printed the warning.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
A Backlog block that Backlog.md 1.x left in GEMINI.md or .github/copilot-instructions.md, CLI or MCP, is now brought to the current block at the same moments as AGENTS.md and CLAUDE.md: opening the terminal UI or backlog browser, backlog mcp, and backlog init (CLI and web setup). One list, UPDATE_ONLY_INSTRUCTION_FILES in src/agent-instructions.ts, names the two files, and one helper, refreshFiles, refreshes them at every moment, so the MCP replacement, version rule, line endings and quoted-marker rules match AGENTS.md. Rules for those files: never created, no block added, a file that cannot be updated is a warning (refreshFailureWarning, the same line at init and at UI or mcp start), and init never commits them. Init names each changed file in its existing Updated: line; the UI and mcp refresh name it in the existing Updated Backlog instructions line.
Verification: src/test/agent-instructions.test.ts covers the refresh of an MCP block in GEMINI.md and a CRLF CLI block in the Copilot file, a second run unchanged, and that refresh and init never create either file or add a block. src/test/cli-init-create.test.ts runs init with auto_commit on a 1.x project: an ignored GEMINI.md is updated, named and not committed; a read-only GEMINI.md gives exit 0, the warning, and AGENTS.md committed. Both init tests failed on the previous head. Type check and Biome pass; full suite 1951 pass, 3 fail, all three the known environment-only scripts/update-nix.test.cjs failures. End to end on copies of a genuine 1.51.0 project: init, backlog browser, backlog mcp, the reviewer's auto-commit cases (ignored, core.excludesFile, untracked, links outside the repository, read-only) and web setup with a read-only GEMINI.md.
Docs: README, the human overview guide, CLI-INSTRUCTIONS.md and backlog init --help name GEMINI.md and the Copilot file, and say removing the block there opts out for good.
<!-- SECTION:FINAL_SUMMARY:END -->
