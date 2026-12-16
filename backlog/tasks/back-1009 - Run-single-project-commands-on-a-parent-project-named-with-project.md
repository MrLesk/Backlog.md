---
id: BACK-1009
title: Run single-project commands on a parent project named with --project
status: Done
assignee:
  - '@claude'
created_date: '2026-12-15T21:52:25Z'
updated_date: '2026-12-16T01:03:56Z'
field_updated_at:
  status: '2026-12-16T00:45:17.688Z'
  assignee: '2026-12-16T00:14:13.505Z'
  content: '2026-12-16T01:03:56.642Z'
labels: []
dependencies: []
references:
  - src/cli.ts
  - src/guidelines/cli-instructions/workspace.md
modified_files:
  - src/cli.ts
  - src/guidelines/cli-instructions/workspace.md
  - src/test/workspace-list.test.ts
  - src/test/tui-workspace-records-pty.test.ts
type: bug
ordinal: 588000
workflow_history:
  - at: '2026-12-15T21:52:26Z'
    status: To Do
  - at: '2026-12-16T00:14:13Z'
    from: To Do
    status: In Progress
  - at: '2026-12-16T00:45:17Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3, 4, 5, 6], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
In a three-level workspace a parent project such as commerce owns tasks and also mounts projects. From the workspace root, `backlog --project commerce task edit COM-1` answers "Choose a project with --project" although one was chosen. Task create, drafts, milestones, doctor, cleanup and board export are refused the same way, while the help for that selector prints the refused command as an example and documents and decisions already accept it. The only way today is to change into the folder and pass `--project .`.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 From a workspace root, task create and task edit with --project <parent> change the parent project's own task files and nothing in its child projects.
- [x] #2 milestone list, milestone add, draft create, doctor, cleanup and board export run on the parent project's own records with --project <parent>.
- [x] #3 task list, search, statistics and task flow with --project <parent> still cover the parent and its descendants.
- [x] #4 Without --project, a command that needs one project is still refused at a workspace root with the current message.
- [x] #5 No command answers "Choose a project" when --project names an existing project.
- [x] #6 The workspace guide no longer tells readers to change directory to edit a parent project's tasks.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. In src/cli.ts, name the commands that read a workspace (the list the preAction hook already keeps) in one function, with a comment that says what both scopes mean: workspace reads cover a parent named with --project together with its mounted projects; every other command works on one project's own records.
2. In the preAction hook: when --project is given for a command that is not a workspace read, open the selected project alone (set BACKLOG_FORCE_PROJECT_ROOT, the flag --project . already uses) instead of refusing. Keep the refusal at a workspace root without --project.
3. The board opens Workspace Overview at a workspace root, but with --project it opens one project's Kanban board (its help says so): treat it as a workspace read only without --project, so --project <parent> board no longer answers "Choose a project".
4. Fix the sentence in src/guidelines/cli-instructions/workspace.md (printed by backlog agent-instructions at a workspace root) that sends readers to change directory.
5. Regression test in src/test/workspace-list.test.ts: three-level workspace; task create/edit, milestone list/add, draft create, doctor, cleanup and board export with --project <parent> touch only the parent's own files; task list, search, statistics and task flow still include the child; the refusal without --project is unchanged.
6. Checks: types, biome, focused and full tests, codehygiene.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
The preAction hook in src/cli.ts is the one place that decides it. handlesWorkspace names the commands that handle a workspace themselves (task list, view and flow, draft list, search, statistics, doc, decision, config, instructions, workspace, overview, browser, and board without --project). Every other command, given --project, now opens the selected project alone with BACKLOG_FORCE_PROJECT_ROOT, the flag --project . already uses, instead of being refused. Without --project at a workspace root the refusal and its message are unchanged.

Board: with --project it now opens the selected project's own Kanban board, as its help says. Before, --project <parent> board opened the parent's Workspace Overview, and without a terminal it answered "Choose a project".

Documents and decisions are in the handlesWorkspace list and are unchanged: create and edit with --project <parent> already reach the parent's own records; view is BACK-1031. task view with --project <parent> still searches the parent and its mounted projects, so with a shared prefix a view and an edit with the same selector can address different projects; edit fails closed when the parent has no such task.

Verified by hand in a scratch three-level workspace: cleanup in a pseudo-terminal archived only the parent's Done task; the sweep of every command with --project <parent> printed no "Choose a project".

Review round: the guide sentence now names the commands that include a parent's mounted projects (task, draft, doc and decision lists, search, statistics, task flow, and task, doc and decision view; exactly the handlesWorkspace set) and says every other command works on that project's own records. The handlesWorkspace comment now says a handler in that group must handle a workspace context itself, since requireProjectRoot() there would answer "Choose a project" under --project <parent>. Rebased onto origin/main e39b3473 without conflicts; type check, Biome, workspace-list, cli-init-create, agent-instructions, tui-agent-instructions-refresh-pty (with RUN_INTERACTIVE_TUI_TESTS=1) and tui-workspace-records-pty pass. task view under --project <parent> stays as it is; the coordinator moves it to BACK-1031.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
--project <parent> now runs single-project commands on the parent's own records instead of answering "Choose a project".

What changed: the preAction hook in src/cli.ts is the one place that decides which projects a command sees. handlesWorkspace names the commands that handle a workspace themselves; under --project <parent> they still read the parent with the projects it mounts, and its comment says their handlers must handle a workspace context. Every other command, given --project, opens the selected project alone through BACKLOG_FORCE_PROJECT_ROOT, the flag --project . already used. The board joins the second group when --project is given, so --project <parent> board opens the parent's own Kanban board, as its help says. The shipped workspace guide (backlog agent-instructions at a workspace root) no longer sends readers to change directory; it names the commands that include a parent's mounted projects and says every other command works on that project's own records.

Evidence: new test "runs one-project commands on a parent named with --project and keeps its mounted projects in workspace reads" in src/test/workspace-list.test.ts (fails before the fix with "Choose a project", passes after) covers task create and edit, milestone add and list, draft create, doctor, board export, cleanup and board without a terminal, an unchanged child project, and task list, search, statistics and task flow over the child. The extended pseudo-terminal test in src/test/tui-workspace-records-pty.test.ts shows --project <parent> board opening the parent's own Kanban. The refusal without --project stays covered by cli-init-create.test.ts and workspace-list.test.ts. Cleanup was also run by hand in a pseudo-terminal and archived only the parent's task. check:types, check and the full suite pass, apart from the three known update-nix environment failures and one watcher timeout that passes alone.

Follow-ups: task view, bare task <id>, doc view and decision view under --project <parent> still search the parent and its mounted projects; BACK-1031 covers them.
<!-- SECTION:FINAL_SUMMARY:END -->
