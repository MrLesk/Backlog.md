---
id: BACK-58
title: Unify task list view to use task viewer component
status: Done
assignee:
  - '@codex'
created_date: '2025-06-14'
updated_date: '2025-06-14'
labels: []
dependencies: []
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Replace the current task list UI with the same detailed view used by 'task view <task-id>' for consistent presentation
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Task list command (`backlog task list`) uses the same enhanced UI as the individual task viewer
- [x] #2 Left pane shows task list with same navigation functionality as current implementation
- [x] #3 Right pane shows detailed task view with all sections (header, metadata, description, acceptance criteria)
- [x] #4 Task selection in left pane updates the detail view in right pane
- [x] #5 All existing keyboard shortcuts and navigation work (Tab, arrows, Esc/q to quit)
- [x] #6 Plain text output (`--plain` flag) remains unchanged
- [x] #7 Code reuses the `generateDetailContent` function and related formatting from task-viewer.ts
- [x] #8 No regression in current task list filtering functionality (status, assignee filters)
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Successfully unified the task list view to use the same enhanced UI as the task viewer component. The implementation involved:

1. **Created `viewTaskEnhancedWithFilteredTasks` function** in `/Users/agavr/projects/Backlog.md/src/ui/task-viewer.ts` - A variant of `viewTaskEnhanced` that accepts filtered tasks instead of loading all tasks.

2. **Updated task list command** in `/Users/agavr/projects/Backlog.md/src/cli.ts` - Replaced the `selectList` approach with direct use of the enhanced viewer for consistent presentation.

3. **Code reuse achieved** - The implementation leverages the existing `generateDetailContent` function and all related formatting utilities from the task viewer, ensuring consistency.

**Key benefits:**
- Unified user experience between `backlog task list` and `backlog task view <id>`
- Enhanced detail view with proper sections (metadata, description, acceptance criteria)
- Preserved all existing functionality including filtering and keyboard navigation
- Clean code reuse with no duplication

**Testing completed:**
- All 220 tests pass with no regressions
- Interactive UI works correctly with split-pane layout
- Plain text output (`--plain` flag) remains unchanged
- Filtering by status and assignee works as expected
<!-- SECTION:NOTES:END -->
