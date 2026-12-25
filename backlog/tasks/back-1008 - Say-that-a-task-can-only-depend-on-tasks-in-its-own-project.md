---
id: BACK-1008
title: Say that a task can only depend on tasks in its own project
status: Done
assignee:
  - '@claude'
created_date: '2026-12-15T21:52:24Z'
updated_date: '2026-12-16T01:20:28Z'
field_updated_at:
  status: '2026-12-16T01:20:28.916Z'
  assignee: '2026-12-16T01:08:37.267Z'
  content: '2026-12-16T01:20:28.916Z'
labels: []
dependencies: []
references:
  - src/core/backlog.ts
  - src/cli.ts
  - src/guidelines/cli-instructions/workspace.md
modified_files:
  - src/core/backlog.ts
  - src/cli.ts
  - src/guidelines/cli-instructions/workspace.md
  - src/guidelines/cli-instructions/task-creation.md
  - src/test/dependency.test.ts
  - src/test/cli-init-create.test.ts
type: bug
ordinal: 587000
workflow_history:
  - at: '2026-12-15T21:52:25Z'
    status: To Do
  - at: '2026-12-16T01:08:37Z'
    from: To Do
    status: In Progress
  - at: '2026-12-16T01:20:28Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3, 4, 5], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
In a workspace, a person or agent who makes CHK-1 depend on AUTH-1 is told the dependency does not exist and to create it first, although search finds AUTH-1 in another project. Each project keeps its own task IDs, so the refusal is right. The message sends the reader in circles, and neither the help nor a guide states the rule. The same text appears in the CLI, the terminal and the browser.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 A dependency on an ID that is not a task of the same project is refused with a message that says the ID was not found in this project and that a task can only depend on tasks in its own project.
- [x] #2 The message no longer tells the reader to create the missing tasks.
- [x] #3 The help for the dependency option of task create and task edit says that dependencies are tasks of the same project.
- [x] #4 The workspace guide printed by backlog agent-instructions at a workspace root states the rule, and the task creation guide no longer suggests dependencies across projects.
- [x] #5 A refused create or edit changes no file, and dependencies inside one project work as before.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Reword the one refusal in core (formatMissingDependenciesError, src/core/backlog.ts): name the IDs as not found in this project, state that a task can only depend on tasks in its own project, drop "Please create these tasks first". Keep LOCAL_TASK_LOOKUP_HINT at the end unchanged, because the CLI uses it for every task lookup and the browser swaps it for its own hint (src/server/project.ts). No lookup into other projects.
2. State the rule in the --dep help of task create and task edit (src/cli.ts; draft edit shares the edit options).
3. Add the rule to the workspace guide (src/guidelines/cli-instructions/workspace.md, "Where to record work") and rewrite the task creation guide bullet that says "Ordered work across separate components".
4. Tests: update the two assertions pinned to the old wording to check the refusal and the named ID; add a dependency test in a two-project workspace run through the CLI from the root: create and edit with a dependency on the other project's task are refused, the message states the rule, no file changes; a dependency on a task of the same project still works.
5. Check help and agent-instructions output by hand; type check, Biome, focused and full tests.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
The refusal is built once in core (formatMissingDependenciesError in src/core/backlog.ts) and now reads: "Dependencies not found in this project: <IDs>. A task can only depend on tasks in its own project." followed by the unchanged LOCAL_TASK_LOOKUP_HINT. The hint stays as it is because the CLI appends it to every task lookup and the browser replaces it with its own hint. Core does not look into other projects: a project does not know its parent workspace.

Evidence (throwaway copy of a workspace with api and shop/web, run from the root):
- `--project api task edit API-2 --dep WEB-1`, `--add-dep WEB-1` and `task create "Cart totals" --dep WEB-1` each exit 1 with the new message. File hashes of the whole workspace are identical before and after. `--dep API-1` on edit and create works.
- Browser API: PUT /api/tasks/API-2 with dependencies ["WEB-1"] answers "Dependencies not found in this project: WEB-1. A task can only depend on tasks in its own project. Task lookups read only the local working copy; ..." (server started on port 6491 and stopped by its PID).
- `task create --help`: "set dependencies on tasks in the same project (comma-separated or repeatable)". `task edit --help` (shared with draft edit): 'replace dependencies with tasks in the same project ("" clears)'.
- `agent-instructions` at the workspace root prints "A task can only depend on tasks in its own project." in "Where to record work". `agent-instructions task-creation` now says "Work that waits for another task in the same project" instead of "Ordered work across separate components".

Tests: the two assertions pinned to the old wording now check that the refusal names the ID. New test "Dependencies in a workspace" in src/test/dependency.test.ts runs the CLI from a two-project workspace root: --dep and --add-dep on edit and --dep on create are refused, no file changes, and a same-project dependency is stored. It checks the rule, not the wording, so it also passes on the old message.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
A dependency on an ID that is not a task of the same project is now refused with "Dependencies not found in this project: <IDs>. A task can only depend on tasks in its own project." plus the existing lookup hint, instead of telling the reader to create the tasks. The text is built once in core (src/core/backlog.ts), so the CLI, terminal UI and browser show it; the browser still swaps the trailing hint for its own. The --dep help of task create and task edit (shared with draft edit) says dependencies are tasks in the same project, the workspace guide states the rule, and the task creation guide no longer suggests dependencies across components.

Verified: CLI from a workspace root refuses --dep and --add-dep on edit and --dep on create with the new message and changes no file; same-project dependencies are stored; the browser API returns the new message with the web hint; help and agent-instructions output checked; new workspace test in src/test/dependency.test.ts; check:types, Biome and the full suite pass except the three known environment-only update-nix failures.
<!-- SECTION:FINAL_SUMMARY:END -->
