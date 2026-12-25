---
id: BACK-1027
title: >-
  Show the workspace's own project and label its counts in backlog workspace
  list
status: Done
assignee:
  - '@claude'
created_date: '2026-12-15T22:23:06Z'
updated_date: '2026-12-16T02:51:19Z'
field_updated_at:
  status: '2026-12-16T01:30:31.253Z'
  assignee: '2026-12-16T01:22:28.379Z'
  content: '2026-12-16T02:51:19.920Z'
labels: []
dependencies: []
references:
  - src/commands/workspace.ts
modified_files:
  - src/commands/workspace.ts
  - src/test/workspace-list.test.ts
type: bug
ordinal: 606000
workflow_history:
  - at: '2026-12-15T22:23:08Z'
    status: To Do
  - at: '2026-12-16T01:22:28Z'
    from: To Do
    status: In Progress
  - at: '2026-12-16T01:30:31Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3, 4, 5], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Every refusal at a workspace root sends the reader to backlog workspace list. That list leaves out the workspace's own project, which can own tasks, documents and decisions and is selected with --project '.'. A parent row prints a count for the project with its mounted projects above a count of its own tasks, and nothing says which is which. The terminal project switcher already lists the root.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 backlog workspace list prints the workspace's own project first, with its name and the selector '.', and --json has it as the first entry of projects.
- [x] #2 The root row shows its prefix and status counts when it owns tasks, and it is still listed when it owns none.
- [x] #3 Each parent row says which count covers the project with its mounted projects and which covers its own tasks.
- [x] #4 With --project <parent>, the parent is listed first under its own key, and its descendants keep the keys and paths the unscoped list prints.
- [x] #5 Rows of projects without children are unchanged.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. In src/commands/workspace.ts, build the listed projects in one function, readListedProjects. The command action reads the selected project and workspace root that the --project hook sets, and passes them in. At a workspace root, put the workspace's own project first as id ".", with the absolute workspace path, relativePath "." and treePath "."; the plain row ends "- .". Like the browser's root entry in src/web/contexts/WorkspaceContext.tsx, it has hasOwnRecords true and no children, and the top-level projects keep no parent. With --project <key>, list that project and its descendants from the outer workspace root (subtreeProjectsOfScope), so keys and paths match the unscoped list, and indent rows by depth below the selected project. Outside a workspace, keep "No projects configured."
2. Names, prefixes and counts keep coming from readWorkspaceProjectSummary and withSubtreeRollups; the root's roll-up covers every listed project.
3. Label the two lines of a parent row: "With mounted projects: N repositories · M open tasks" and "Own tasks: Prefix: ...". Own counts still show only when the parent owns tasks, so a root without tasks is listed without them. Rows of projects without children stay as they are.
4. Say in the command help that the list shows each project's --project key.
5. Update the pinned arrays in src/test/workspace-list.test.ts and extend those tests for AC #1 to #4.
6. Capture plain and --json output before and after on a playground copy to show rows of projects without children are unchanged; run types, Biome and the workspace tests.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Change: src/commands/workspace.ts builds the listed projects in one function, readListedProjects. The command action reads the selected project and workspace root that the --project hook in src/cli.ts sets, and passes them in.
- At a workspace root, and with --project ., the workspace's own project comes first with id ".". In --json its path is the absolute workspace path, and relativePath and treePath are "."; the plain row ends "- .". Like the browser's root entry (src/web/contexts/WorkspaceContext.tsx), it has hasOwnRecords true and lists no children, and the top-level projects keep no parentId. Expanding children from the entries without a parent therefore reaches each project once, and isLeafOrRecordProject keeps the root.
- withSubtreeRollups computes the root's roll-up from every listed project, so its "With mounted projects" line is the same as before.
- With --project <key>, the list is subtreeProjectsOfScope of the outer workspace's projects, so keys, paths and JSON entries are the unscoped ones. Plain rows are indented by depth below the selected project, so that project starts at the left edge.
- Outside a workspace it still prints "No projects configured.".
- Parent rows read "With mounted projects: N repositories · M open tasks" and "Own tasks: Prefix: ...". Own counts still show only when the parent owns tasks. The repository count covers mounted repositories without children, the definition backlog overview uses.
- The help line says the list shows each project's --project key.

Before and after on a copy of backlog-groma-playground, captures in /private/tmp/claude-501/s/454321329937/scratchpad/back-1027/before, after and round2:
- Unscoped plain: the only changes are the new first row (Orbit Cloud (.) - ., With mounted projects: 5 repositories · 13 open tasks, Own tasks: Prefix: orb ...) and the labels on the two parent rows. Every row of a project without children is byte-identical.
- Unscoped JSON: "." is the first entry, with the absolute workspace path, relativePath and treePath ".", hasOwnRecords true and no children. The other entries are identical to before.
- --project commerce: plain and JSON equal the commerce part of the unscoped list. --project storefront-web prints its one row at the left edge.
- --project . prints the same as the unscoped list. Inside a project without children it still prints "No projects configured.".

Tests in src/test/workspace-list.test.ts. Pinned arrays now start with ".". Checks:
- the root entry (name, ".", tree path, prefix, counts, roll-up); isLeafOrRecordProject keeps it; expanding children from the entries without a parent reaches every project once;
- the starts of the first six plain lines, with both labels;
- a root without own tasks that is listed without an own-tasks line;
- --project commerce JSON equal to the unscoped entries, and its plain text a contiguous part of the unscoped plain text;
- --project checkout, a nested parent, starting at the left edge with its child indented by two spaces.
Against the first review round's command, the root-entry and nested-parent checks fail (2 of 13 tests); with the change, 13 of 13 pass. All seven workspace test files pass (60 tests). Type check and Biome pass.

Third round, wording only: this record now gives the root entry's JSON path as absolute, and the readListedProjects comment names src/web/contexts/WorkspaceContext.tsx. Rebased onto origin/main 23b3319e; the type check and src/test/workspace-list.test.ts pass again.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
backlog workspace list now starts with the workspace's own project, named by its project name and the selector ".", with a plain row ending "- .". It is also the first entry of projects in --json, with the absolute workspace path and relativePath and treePath ".". Like the browser's root entry, it has hasOwnRecords true and lists no children, and its roll-up covers every listed project. Top-level projects keep no parent. Each parent row labels its two count lines: "With mounted projects: N repositories · M open tasks" and "Own tasks: Prefix: ...". As before, the own line shows only when the project owns tasks, so a workspace without tasks is listed with its roll-up alone.

With --project <key>, the list shows that project at the left edge, then its descendants, with the keys, paths and JSON entries the unscoped list prints. Before, the descendants had paths relative to the selected project. Names, prefixes and counts still come from readWorkspaceProjectSummary and withSubtreeRollups.

Rows and JSON entries of projects without children are unchanged; the before and after captures are in the notes. Verified with src/test/workspace-list.test.ts (13 of 13 pass) and the seven workspace test files (60 tests); the type check and Biome pass.
<!-- SECTION:FINAL_SUMMARY:END -->
