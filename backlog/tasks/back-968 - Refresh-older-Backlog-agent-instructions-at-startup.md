---
id: BACK-968
title: Refresh older Backlog agent instructions at startup
status: Done
assignee:
  - '@codex'
created_date: '2026-12-13T18:45:20Z'
updated_date: '2026-12-13T18:53:16Z'
field_updated_at:
  status: '2026-12-13T18:53:16.004Z'
  content: '2026-12-13T18:53:16.005Z'
labels: []
dependencies: []
references:
  - src/agent-instructions.ts
  - src/cli.ts
modified_files:
  - src/test/cli-init-create.test.ts
  - src/cli.ts
  - src/guidelines/index.ts
  - src/agent-instructions.ts
  - src/index.ts
  - src/test/agent-instructions.test.ts
  - README.md
  - src/guidelines/human-instructions/overview.md
type: enhancement
ordinal: 547000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Agents can keep following outdated commands after a CLI upgrade because project guidance is only rewritten during setup. Refresh the installed Backlog block when a user or agent starts the CLI in that project.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Startup in the selected project refreshes older managed Backlog blocks in AGENTS.md and CLAUDE.md using the same guidance as init.
- [x] #2 Current or newer instructions, unrelated text and the other product's block are preserved.
- [x] #3 Startup does not register missing blocks, create instruction files, commit changes or change normal command output.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Use the same embedded managed block for explicit setup and startup. Limit automatic refresh to the project selected by the CLI, keeping normal output intact.
2. The requested startup rule is absent from setup tests. Exercise real CLI commands in isolated projects to catch stale guidance, edits outside the managed section and downgrades. Check absent files and repeated runs.
3. Document the startup behavior, run project checks and verify the two CLIs on a shared file.

4. Use a dedicated instruction version. Refresh complete unversioned blocks once and ignore inline marker examples.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
The startup regression failed first on stale guidance, then caught marker names quoted inline. Both now pass. bun run check:types, bun run check, 67 tests in five CLI and instruction suites, the compiled build and Code Hygiene all passed on the scoped changes. With both compiled tools on one file, both startup orders worked with --project and --in. Verified CRLF, symlinks, clean JSON, no staging, no write on repeat, no change to the parent or an uninitialized nested Git repository, and no new files when registrations were absent.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Backlog updates installed, older or unversioned instructions in the selected project at startup. Setup and refresh share one embedded instruction version. Unrelated releases leave current files alone, and explicit setup still controls registration.
<!-- SECTION:FINAL_SUMMARY:END -->

## Questions & answers

<!-- SECTION:QUESTIONS:BEGIN -->
### Q1

Asked 2026-12-13T18:52:19Z by @codex

> Should startup upgrade managed blocks that predate version markers?

Answered 2026-12-13T18:52:20Z by @alex

> Yes, upgrade unversioned managed blocks too.

### Q2

Asked 2026-12-13T18:52:21Z by @codex

> Should updates follow the instruction version or the CLI release version?

Answered 2026-12-13T18:52:23Z by @alex

> Update only when the embedded instructions change.
<!-- SECTION:QUESTIONS:END -->
