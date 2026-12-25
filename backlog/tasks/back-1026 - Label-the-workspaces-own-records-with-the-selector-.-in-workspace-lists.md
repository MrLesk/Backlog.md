---
id: BACK-1026
title: Label the workspace's own records with the selector . in workspace lists
status: Done
assignee:
  - '@claude'
created_date: '2026-12-15T22:23:05Z'
updated_date: '2026-12-16T02:37:41Z'
field_updated_at:
  status: '2026-12-16T02:20:35.823Z'
  assignee: '2026-12-16T02:16:01.866Z'
  content: '2026-12-16T02:37:41.162Z'
labels: []
dependencies: []
references:
  - src/core/superproject-queries.ts
  - src/core/workspace.ts
modified_files:
  - src/core/superproject-queries.ts
  - src/core/workspace.ts
  - src/test/workspace-list.test.ts
type: bug
ordinal: 605000
workflow_history:
  - at: '2026-12-15T22:23:06Z'
    status: To Do
  - at: '2026-12-16T02:16:01Z'
    from: To Do
    status: In Progress
  - at: '2026-12-16T02:20:14Z'
    checked: {ac: [1, 2, 3, 4, 5, 6], dod: [1, 2, 3]}
  - at: '2026-12-16T02:20:35Z'
    from: In Progress
    status: Done
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
At a workspace root, plain lists tag the workspace's own records [root]. A person or agent who passes that to --project root is told the project is unknown, and the message does not mention '.', the selector that works. JSON and task flow already say '.', and every other printed tag is a working selector.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Plain task list, draft list, doc list, decision list and search at a workspace root tag the workspace's own records [.].
- [x] #2 The terminal workspace task and search lists show the same tag.
- [x] #3 Passing the tag's value to --project selects those records.
- [x] #4 An unknown --project value is answered with a message that names --project . for the workspace root and points to backlog workspace list.
- [x] #5 Child project tags and all JSON output are unchanged.
- [x] #6 The "workspace plain rows" test in src/test/workspace-list.test.ts also covers the workspace's own records, selected with '.'.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Tag: formatScopeTag (src/core/superproject-queries.ts) prints the workspace root's own scope as [.], its selector, instead of [root]. Plain lists, search, the duplicate-ID warning prefix, the workspace refusal prefix and the terminal task and search views all use it. JSON keeps project "."; child tags keep their tree path.
2. Unknown --project: selectWorkspaceProject (src/core/workspace.ts), which only resolves --project, answers an unknown value with a message that names --project . for the workspace root and points to backlog workspace list. requireWorkspaceProject keeps its message for its other callers (promote and demote sources and destinations, statistics scopes), where "." is not a valid answer. The shared lookup is split out so both use the same matching.
3. Tests: the "workspace plain rows" test gets records in the workspace root and adds "." to its selectors, so each root row must equal the --project . row after [.]. A second test in that block checks the unknown --project message and exit code.
4. Evidence: run the BACK-1053 capture fixture before and after; only the root tag changes, child tags and JSON stay byte-identical.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Tag: formatScopeTag prints the project's tree path, which for the workspace root's own scope is "."; the [root] special case is gone. Every workspace plain list, search, the duplicate-ID warning prefix, the workspace refusal prefix and the terminal task and search views use that function.

Unknown --project: only selectWorkspaceProject (the --project resolver) names --project . in its message. requireWorkspaceProject keeps the old message: its other callers are decision and document moves, which cannot use the workspace root as a mounted project, and statistics scopes, which come from the browser's ?scope= address, never from --project. Both share one lookup, findWorkspaceProject, and one readability check.

Evidence (throwaway workspace with root records: task, draft, doc, decision; 16 reads in 7 contexts, before = the BACK-1053 commit this task was first built on (8d0dd516), after = this change):
- At the root, the only change in plain task list, draft list, search, doc list, doc search, decision list and decision search output is [root] -> [.] at the start of the workspace's own rows (also in indented doc and decision search rows). The exclude-status refusal now reads "[.] Invalid exclude-status: ...".
- Every JSON output and every child tag ([api], [shop], [shop/web]) is byte-identical.
- --project root and --project bogus now print: Unknown project "<value>". Use --project . for the workspace root. Run backlog workspace list to see available projects. (exit 1, as before).
- The terminal task list and search views at the root show PLAT-1 and doc-1 with [.] (checked in tmux).

Left for BACK-1028: under --project <parent>, the parent's own records were tagged [root] and are now [.], which matches their JSON project "." but selects the top workspace root, not the parent. BACK-1028 makes scoped lists name projects from where the command runs.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Workspace lists now tag the workspace root's own records [.], the value --project takes to select them, instead of [root].

- formatScopeTag (src/core/superproject-queries.ts) prints the tree path for every project, "." for the root. That covers plain task, draft, doc and decision lists, search, the duplicate-ID warning and refusal prefixes, and the terminal task and search views. JSON output and child tags are unchanged.
- An unknown --project value is answered with: Unknown project "<value>". Use --project . for the workspace root. Run backlog workspace list to see available projects. Only the --project resolver (selectWorkspaceProject in src/core/workspace.ts) says this; decision and document moves and statistics keep their message and share the same project lookup.

Tests: the "workspace plain rows" test now has records in the workspace root and checks that each root row equals the --project . row after [.]; a new "unknown --project value" block checks the message and exit code. Both fail on the previous code. Checks: check:types, `bun run check .`, focused tests (workspace-list, workspace-records, server-workspace-records, server-workspace, statistics tests, cli-task-flow, the interactive workspace records test); no full suite, as instructed.
<!-- SECTION:FINAL_SUMMARY:END -->
