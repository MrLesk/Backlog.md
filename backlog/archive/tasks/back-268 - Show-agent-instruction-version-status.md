---
id: BACK-268
title: Show agent instruction version status
status: To Do
assignee:
  - '@codex'
created_date: '2025-09-17T19:19:00Z'
updated_date: '2026-12-08T17:56:32Z'
labels: []
dependencies: []
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Expose tooling so users can see whether their local agent instruction files match the embedded reference version. Core should read the marker we embed, compare local vs bundled, and surface the result so future UX (nudges) can build on it.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Command or subcommand reports local vs bundled version for each agent instruction type
- [ ] #2 Handles missing or legacy files without version markers gracefully
- [ ] #3 Unit/integration tests cover up-to-date, outdated, and missing scenarios
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Decide where to surface comparison (new agents subcommand or flag on existing update command).
2. Read version from bundled instructions and from existing task files.
3. Implement comparison + status reporting structure.
4. Cover edge cases (missing file, unknown format) with tests.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Archived for Backlog 2.0: vendor-specific init setup and versioned multi-file agent instruction prompts are replaced by zero-prompt AGENTS.md / CLAUDE.md detection and backlog agent-instructions.
<!-- SECTION:NOTES:END -->
