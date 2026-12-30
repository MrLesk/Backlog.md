---
id: BACK-199
title: Add version parameter to board export command
status: Done
assignee: []
created_date: '2025-07-22'
labels: []
dependencies: []
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Enable users to include custom version strings when exporting Kanban boards. This allows for better versioning in exports and enables the release workflow to include the actual version number in README updates.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Board export command accepts --export-version parameter
- [x] #2 Version string is displayed in exported board header
- [x] #3 Parameter accepts any custom string format
- [x] #4 README documentation includes usage examples
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Implemented --export-version option for the board export command. Used this parameter name to avoid conflict with commander.js built-in --version flag. The version string is passed as-is without modification, allowing users to use any format they prefer. Updated release workflow to use this new parameter. Also updated README with examples showing various version formats.
<!-- SECTION:NOTES:END -->
