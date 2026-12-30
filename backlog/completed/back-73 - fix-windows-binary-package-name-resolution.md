---
id: BACK-73
title: Fix Windows binary package name resolution
status: Done
assignee:
  - '@codex'
created_date: '2025-06-15'
updated_date: '2025-06-15'
labels:
  - bug
  - windows
  - packaging
dependencies: []
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
`backlog board view` fails on Windows with:
```
Binary package not installed for win32-x64.
```
The CLI wrapper computes the package name using `process.platform` directly, producing `backlog.md-win32-x64`. However the published package for Windows is `backlog.md-windows-x64`. Add a mapping so Windows uses the correct package name.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 CLI resolves `backlog.md-windows-x64` on Windows and spawns the binary successfully.
- [x] #2 Tests cover the platform mapping logic.
- [x] #3 Release workflow includes any new script files.
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
- Added resolveBinary.cjs to map win32 to windows and exported helpers
- Updated cli.cjs to use resolveBinaryPath for selecting binary
- Modified release workflow to package resolveBinary.cjs
- Created unit tests for getPackageName mapping
<!-- SECTION:NOTES:END -->
