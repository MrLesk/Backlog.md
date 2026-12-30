---
id: BACK-56
title: Simplify TUI blessed import
status: Done
assignee:
  - '@codex'
created_date: '2025-06-14'
updated_date: '2025-06-14'
labels:
  - refactor
dependencies: []
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Remove dynamic loading of blessed library
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Blessed imported statically across UI modules
- [x] #2 Dynamic import helpers removed
- [x] #3 Tests and build succeed
- [x] #4 Task committed to repository
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Simplified all UI modules to import `blessed` directly since Bun bundles
dependencies. Removed runtime fallbacks and updated tests accordingly.
<!-- SECTION:NOTES:END -->
