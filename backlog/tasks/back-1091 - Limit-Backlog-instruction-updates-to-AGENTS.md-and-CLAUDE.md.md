---
id: BACK-1091
title: Limit Backlog instruction updates to AGENTS.md and CLAUDE.md
status: Done
assignee:
  - '@codex'
created_date: '2026-12-19T04:38:24Z'
updated_date: '2026-12-19T04:56:12Z'
field_updated_at:
  status: '2026-12-19T04:56:12.779Z'
  content: '2026-12-19T04:56:12.779Z'
labels: []
dependencies: []
references:
  - agent-instructions
modified_files:
  - src/test/cli-init-create.test.ts
  - src/test/agent-instructions.test.ts
  - src/agent-instructions.ts
  - src/cli.ts
  - CLI-INSTRUCTIONS.md
  - src/guidelines/human-instructions/overview.md
  - MIGRATING-TO-2.0.md
type: bug
ordinal: 669000
workflow_history:
  - at: '2026-12-19T04:38:25Z'
    status: To Do
  - at: '2026-12-19T04:51:08Z'
    from: To Do
    status: In Progress
  - at: '2026-12-19T04:56:12Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Backlog 2.0 still rewrites old instruction blocks in GEMINI.md and .github/copilot-instructions.md during upgrade, init and startup. These files are outside the set Backlog should manage.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Backlog leaves both files untouched, including old CLI and MCP blocks, on upgrade, initialization, UI startup and retired MCP startup.
- [x] #2 Existing creation, refresh, preservation and commit behavior for AGENTS.md and CLAUDE.md stays in place.
- [x] #3 The setup help and guides name only supported instruction files and explain how to handle any stale custom MCP guidance.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Verify upgrade, initialization, browser startup and the retired MCP command against old marked and unmanaged files.
2. Remove the additional file list and its extra init pass. Use the existing AGENTS.md and CLAUDE.md selection for both init and refresh.
3. Align setup help and guides. Verify stale blocks, custom text, commit behavior and absent files with focused tests and a native build.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Reproduced both rewrites using 1.57.4 and a 2.0 build. The new CLI regression test failed before the fix and passed afterward. The compiled macOS ARM64 build preserved both bytes and timestamps on first use, later reads, init, browser startup and retired MCP startup. Missing files stayed absent. An isolated Git project with autoCommit enabled kept custom instructions and committed only AGENTS.md and CLAUDE.md. Checked the compiled setup help and instructions in a 1.x MCP-only project.

Bun 1.5.0 passed type checking, Biome, 85 tests across five suites, the interactive terminal refresh test and compiled build smoke checks. The code hygiene review found no issues in the changed lines.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Removed the extra 1.x instruction file updater. Setup and refresh now share the same two supported paths. Updated the setup help and upgrade guide. Users who keep old MCP guidance in other instruction files must update it themselves.
<!-- SECTION:FINAL_SUMMARY:END -->

## Questions & answers

<!-- SECTION:QUESTIONS:BEGIN -->
### Q1

Asked 2026-12-19T04:38:46Z by @codex

> Should 2.0 refresh a managed Backlog section left by 1.x in a Gemini or Copilot instruction file?

Answered 2026-12-19T04:38:47Z by @alex

> Leave both files alone, even if a Backlog section is present.
<!-- SECTION:QUESTIONS:END -->
