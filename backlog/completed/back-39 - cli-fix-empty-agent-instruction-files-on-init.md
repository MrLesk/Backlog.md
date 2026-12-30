---
id: BACK-39
title: 'CLI: fix empty agent instruction files on init'
status: Done
assignee:
  - '@codex'
reporter: '@MrLesk'
created_date: '2025-06-10'
updated_date: '2025-06-10'
labels:
  - cli
  - bug
dependencies: []
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Backlog init should populate selected agent instruction files with default content instead of creating empty files.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Selected agent instruction files contain default guideline text after running `backlog init`
- [x] #2 Automated test verifies non-empty content is written to each created file
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
- Imported guideline constants may resolve to file paths when bundled. Added
  `_loadAgentGuideline` helper to read file contents when needed.
- `addAgentInstructions` now loads guideline text before writing files, ensuring
  non-empty content in `AGENTS.md`, `CLAUDE.md`, and `.cursorrules`.
- Updated CLI and tests to verify content length instead of specific words.
<!-- SECTION:NOTES:END -->
