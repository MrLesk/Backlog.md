---
id: BACK-4.5
title: "CLI: Init prompts for reporter name and global/local config"
status: "Done"
assignee: @MrLesk
reporter: @MrLesk
created_date: 2025-06-08
updated_date: 2025-06-08
labels: ["cli", "config"]
milestone: m-1
dependencies: ["task-3"]
parent_task_id: task-4
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Enhance `backlog init` with interactive prompts:

- Ask for a default **reporter** name for new tasks.
- Prompt whether to store this configuration globally or only for the current repository.
- When storing locally, create a hidden `.user` settings file and make sure it is ignored by Git.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Running `backlog init` asks for a default reporter name.
- [x] #2 User can choose between storing the reporter setting globally or locally.
- [x] #3 Choosing the local option creates a `.user` settings file and appends it to `.gitignore`.
- [x] #4 Reporter name saved based on the chosen scope.
<!-- AC:END -->
