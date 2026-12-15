---
id: BACK-1009
title: Run single-project commands on a parent project named with --project
status: To Do
assignee: []
created_date: '2026-12-15T21:52:25Z'
labels: []
dependencies: []
references:
  - src/cli.ts
  - src/guidelines/cli-instructions/workspace.md
type: bug
ordinal: 588000
workflow_history:
  - at: '2026-12-15T21:52:26Z'
    status: To Do
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
In a three-level workspace a parent project such as commerce owns tasks and also mounts projects. From the workspace root, `backlog --project commerce task edit COM-1` answers "Choose a project with --project" although one was chosen. Task create, drafts, milestones, doctor, cleanup and board export are refused the same way, while the help for that selector prints the refused command as an example and documents and decisions already accept it. The only way today is to change into the folder and pass `--project .`.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 From a workspace root, task create and task edit with --project <parent> change the parent project's own task files and nothing in its child projects.
- [ ] #2 milestone list, milestone add, draft create, doctor, cleanup and board export run on the parent project's own records with --project <parent>.
- [ ] #3 task list, search, statistics and task flow with --project <parent> still cover the parent and its descendants.
- [ ] #4 Without --project, a command that needs one project is still refused at a workspace root with the current message.
- [ ] #5 No command answers "Choose a project" when --project names an existing project.
- [ ] #6 The workspace guide no longer tells readers to change directory to edit a parent project's tasks.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 bun run check:types passes when TypeScript touched
- [ ] #2 bun run check . passes when formatting/linting touched
- [ ] #3 bun test (or scoped test) passes
<!-- DOD:END -->
