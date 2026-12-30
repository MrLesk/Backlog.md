---
id: BACK-82
title: Add --plain flag to task view command for AI agents
status: Done
assignee:
  - '@claude'
created_date: '2025-06-17'
updated_date: '2025-06-17'
labels: []
dependencies: []
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Add --plain flag to task view command to output plain text format suitable for AI agents. The task list command already has --plain support, but task view always shows the interactive TUI.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Add --plain flag to `backlog task view <id>` command
- [x] #2 Add --plain flag to `backlog task <id>` shortcut command  
- [x] #3 Plain output shows task metadata (ID, title, status, assignee, labels, dates)
- [x] #4 Plain output shows full markdown content of the task
- [x] #5 No TUI escape codes in plain output
- [x] #6 Tests pass and code follows project standards
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Added `--plain` flag support to task commands:
- `backlog task view <id> --plain` - Outputs raw markdown content
- `backlog task <id> --plain` - Outputs raw markdown content  
- `backlog task list --plain` - Outputs plain text task list

The implementation simplifies the output to just show the raw markdown file content for task view commands, avoiding duplication of frontmatter data. For the list command, it shows a simple text-based list grouped by status.

### Technical Details
- Added workaround for bun compile issue where commander options aren't properly passed through in compiled binaries by checking `process.argv.includes("--plain")`
- Fixed Windows CI test failures by handling Bun.spawnSync stdout/stderr redirection issue
- All commands now output plain text suitable for AI agents to parse without TUI escape codes
<!-- SECTION:NOTES:END -->