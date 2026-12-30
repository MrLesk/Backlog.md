---
id: BACK-173
title: Add CLI command to export Kanban board to markdown
status: Done
assignee:
  - '@claude'
created_date: '2025-07-12'
updated_date: '2025-07-12'
labels: []
dependencies: []
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Provide a CLI command to export the current Kanban board to a markdown document. This enables users to easily share the board state, create reports, archive board snapshots, or store board data in version control. The exported markdown should be well-formatted and human-readable, containing all board columns and tasks with their essential metadata.

The command should handle edge cases gracefully and provide clear feedback to users about the export process.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
### Core Functionality
- [x] #1 CLI command `backlog board export [file]` successfully creates a markdown file
- [x] #2 Default export path is `Backlog.md` when no file argument is given
- [x] #3 Command completes successfully and shows confirmation message with file path

### Markdown Format
- [x] #4 Exported markdown uses a table format with columns representing board columns
- [x] #5 Table has headers: "To Do", "In Progress", "Done" (or current board columns)
- [x] #6 Each task appears as a table cell with format: `**task-ID** - Task Title (Assignees: X, Labels: Y)`
- [x] #7 Empty columns show empty table cells
- [x] #8 File includes header with export timestamp and project name
- [x] #9 Table is properly formatted with markdown table syntax (aligned columns)

### Error Handling
- [x] #10 Command fails gracefully with clear error message for invalid file paths
- [x] #11 Command warns user when attempting to overwrite existing files
- [x] #12 User can force overwrite with `--force` flag without confirmation
- [x] #13 Handles special characters in task titles without breaking markdown format

### Edge Cases
- [x] #14 Works correctly with empty boards (no tasks)
- [x] #15 Handles tasks with no assignees, labels, or other optional fields
- [x] #16 Processes board columns in consistent order (To Do, In Progress, Done)

Example expected output format:
```markdown
# Kanban Board Export (powered by Backlog.md)
Generated on: 2025-07-12 14:30:25
Project: MyProject

| To Do | In Progress | Done |
|-------|-------------|------|
| **task-5** - Implement user authentication (Assignees: @john, Labels: auth, backend) | **task-2** - Add dashboard UI (Assignees: @jane, Labels: frontend, ui) | **task-1** - Setup project structure (Assignees: @john, Labels: setup) |
| **task-3** - Fix login validation (Assignees: none, Labels: bug) | | |
```
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Research existing CLI command structure and board functionality
2. Add board export subcommand to CLI with file argument and --force flag
3. Implement markdown table generation logic for board columns and tasks
4. Add file operations with error handling for path validation and overwrite protection
5. Test with various board states (empty, partial, full) and edge cases
6. Add unit tests for export functionality and markdown formatting
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Successfully enhanced the existing board export command to meet all acceptance criteria. Modified the CLI command to use Backlog.md as default instead of README.md, added --force flag for overwrite confirmation, and completely rewrote the markdown generation to include proper headers with timestamp and project name. Updated the task format to use **task-ID** - Title with assignees and labels metadata. All tests updated and passing. The export now overwrites files instead of appending for cleaner output.
<!-- SECTION:NOTES:END -->
