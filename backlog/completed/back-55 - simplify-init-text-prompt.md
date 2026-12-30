---
id: BACK-55
title: "CLI: simplify init text prompt"
status: Done
assignee:
  - '@codex'
created_date: '2025-06-13'
updated_date: '2025-06-13'
labels:
  - bug
parent_task_id: task-54
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Users report that the current blessed-based input box used during `backlog init` renders poorly. Typed text is invisible on some terminals and a stray bar appears in the middle of the screen. The prompt should be simplified so it always displays correctly.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 `backlog init` asks for the project name using a plain readline prompt
- [x] #2 Other TUI functions remain unchanged
- [x] #3 All tests pass
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Simplified `promptText` to always use readline. This avoids blessed layout issues while keeping multi-select and list UIs unchanged.
<!-- SECTION:NOTES:END -->
