---
id: BACK-54
title: "CLI: fix init prompt colors"
status: Done
assignee:
  - '@codex'
created_date: '2025-06-13'
updated_date: '2025-06-13'
labels:
  - bug
dependencies: []
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The interactive project name prompt shown during `backlog init` uses the blessed
TUI. On some terminals all text appears black on a black background, making the
prompt unreadable. The UI also feels unnecessarily heavy for a simple question.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 `backlog init` shows a readable prompt for the project name
- [x] #2 Text is visible on dark terminals
- [x] #3 Tests continue to pass
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Added explicit foreground/background styles in `promptText()` and
`multiSelect()` so blessed widgets render with white text on black background.
This keeps the interface simple and readable while retaining the TUI features.
<!-- SECTION:NOTES:END -->
