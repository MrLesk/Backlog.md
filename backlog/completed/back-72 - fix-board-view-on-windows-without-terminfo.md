---
id: BACK-72
title: Fix board view on Windows without terminfo
status: Done
assignee: []
created_date: '2025-06-15'
updated_date: '2025-06-16'
labels:
  - bug
  - windows
dependencies: []
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
`backlog board view` fails on Windows with an error similar to:
```
ENOENT: no such file or directory, open 'C:\a\Backlog.md\Backlog.md\node_modules\blessed\usr\xterm'
```
The compiled CLI looks for blessed's terminfo files relative to the build path. When installed globally, this path does not exist. Disable blessed's Tput initialization by passing `tput: false` when creating screens so board and other UI screens work without terminfo files.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 All `blessed.screen` calls use `{ tput: false }`
- [x] #2 Windows build runs `backlog board view` without ENOENT errors
- [x] #3 Tests updated and passing
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
- Disabled `Tput` in every screen creation to avoid missing terminfo files on Windows.
- Updated `line-wrapping.test.ts` to pass `{ tput: false }` when creating screens.
- Verified the board view works on Windows without ENOENT errors.
- UPDATE: The migration to bblessed (github:context-labs/bblessed) provides better cross-platform support and eliminates the need for terminfo patches entirely.
<!-- SECTION:NOTES:END -->
