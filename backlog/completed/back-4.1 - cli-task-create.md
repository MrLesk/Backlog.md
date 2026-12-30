---
id: BACK-4.1
title: "CLI: Task Creation Commands"
status: Done
assignee: @MrLesk
reporter: @MrLesk
created_date: 2025-06-04
labels: ["cli", "command"]
milestone: m-1
dependencies: ["task-3"]
parent_task_id: task-4
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Implement commands for creating tasks, drafts, and subtasks:

- `backlog task create` to add active tasks.
- `backlog draft create` to create tasks in draft mode.
- `backlog task create --parent <task-id>` to create a subtask under an existing task.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Commands create Markdown files in the correct directories.
- [x] #2 Required metadata is captured from flags or prompts.
- [x] #3 Subtasks are saved using decimal IDs under `.backlog/tasks/`.
- [x] #4 Changes are committed with a descriptive message.
<!-- AC:END -->
