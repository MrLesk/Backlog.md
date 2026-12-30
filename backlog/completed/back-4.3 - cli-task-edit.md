---
id: BACK-4.3
title: "CLI: Task Editing"
status: Done
assignee: @MrLesk
reporter: @MrLesk
created_date: 2025-06-04
updated_date: 2025-06-08
labels: [cli, command]
milestone: m-1
dependencies: [task-4.2]
parent_task_id: task-4
---
## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Implement editing of existing tasks:

- `backlog task edit <task-id>`
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Updates to title, description, status, labels, and assignee are persisted.
- [x] #2 The command respects YAML frontmatter formatting.
- [x] #3 A commit records the changes to the task file.
<!-- AC:END -->
