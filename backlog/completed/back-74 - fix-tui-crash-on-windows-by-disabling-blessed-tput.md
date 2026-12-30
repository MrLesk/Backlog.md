---
id: BACK-74
title: Fix TUI crash on Windows by disabling blessed tput
status: Done
assignee:
  - '@codex'
created_date: '2025-06-15'
updated_date: '2025-06-15'
labels:
  - bug
  - windows
dependencies: []
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Windows builds fail when board view tries to load built-in terminfo. Initialize blessed program with tput:false
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 All TUI screens create a program with `{ tput: false }` and pass it to `blessed.screen()`
- [x] #2 Windows binary runs `backlog board view` without ENOENT or isAlt errors
- [x] #3 Tests updated to reflect new initialization
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
- Wrap screen initialization in helper to reuse across modules
- UPDATE: With the migration to bblessed (github:context-labs/bblessed), this issue is better handled as bblessed is optimized for Bun and cross-platform compatibility
<!-- SECTION:NOTES:END -->
