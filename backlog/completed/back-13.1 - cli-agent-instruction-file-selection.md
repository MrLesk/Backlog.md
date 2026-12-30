---
id: BACK-13.1
title: 'CLI: Agent Instruction File Selection'
status: Done
assignee: []
reporter: '@MrLesk'
created_date: '2025-06-09'
updated_date: '2025-06-09'
labels:
  - cli
  - agents
dependencies: []
parent_task_id: task-13
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Replace the existing yes/no prompt in `backlog init` with a multi-select menu. Users can choose any combination of the following guideline files to update with Backlog instructions:

- `.cursorrules`
- `CLAUDE.md`
- `AGENTS.md`
- `README.md`
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 `backlog init` displays a multi-select prompt for agent instruction files.
- [x] #2 Users can select one or more files, or skip entirely.
- [x] #3 Selected files are created or appended with instructions; unselected files remain unchanged.
- [x] #4 Automated tests cover the new selection flow.
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
* Replaced yes/no prompt with numbered multi-select menu in `src/cli.ts:52-65`.
* Users can select from `.cursorrules`, `CLAUDE.md`, `AGENTS.md`, and `README.md` files.
* Menu displays numbered options (1-4) and accepts comma-separated selections.
* Blank input skips agent instruction file creation entirely.
* Implementation uses `addAgentInstructions()` function to handle file creation/appending.
* Test coverage provided by "should create agent instruction files when requested" in `src/test/cli.test.ts`.
* Maintains backward compatibility while improving user experience with more granular control.
<!-- SECTION:NOTES:END -->
