---
id: BACK-4.2
title: "CLI: Task Listing and Viewing"
status: Done
assignee: @MrLesk
reporter: @MrLesk
created_date: 2025-06-04
labels: ["cli", "command"]
milestone: m-1
dependencies: ["task-4.1"]
parent_task_id: task-4
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Add commands to browse tasks:

- `backlog task list` / `backlog tasks list` to show tasks.
- `backlog task view <task-id>` or `backlog task <task-id>` to show a specific task.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Listing shows tasks grouped by status.
- [x] #2 Viewing displays task details with Markdown formatting.
- [x] #3 Commands do not modify task files.
<!-- AC:END -->
