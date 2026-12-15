---
id: BACK-1005
title: Use one JSON envelope per list command in a project and at a workspace root
status: Done
assignee:
  - '@claude'
created_date: '2026-12-15T21:52:20Z'
updated_date: '2026-12-15T23:38:05Z'
field_updated_at:
  status: '2026-12-15T23:20:33.718Z'
  assignee: '2026-12-15T23:06:48.833Z'
  content: '2026-12-15T23:38:05.179Z'
labels: []
dependencies:
  - BACK-1004
references:
  - src/commands/subproject-read.ts
  - src/formatters/json-output.ts
modified_files:
  - src/test/workspace-list.test.ts
  - src/test/cli-records-2-0.test.ts
  - src/formatters/json-output.ts
  - src/cli.ts
  - src/commands/subproject-read.ts
  - CLI-INSTRUCTIONS.md
type: bug
ordinal: 584000
workflow_history:
  - at: '2026-12-15T21:52:21Z'
    status: To Do
  - at: '2026-12-15T23:06:48Z'
    from: To Do
    status: In Progress
  - at: '2026-12-15T23:20:24Z'
    checked: {ac: [1, 2, 3, 4, 5], dod: [1, 2, 3]}
  - at: '2026-12-15T23:20:33Z'
    from: In Progress
    status: Done
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The same command returns a different envelope depending on where it runs. `task list --json` is documented as kind `task-list`, with `total` and `nextSkip` only when the list is cut. At a workspace root it prints kind `workspace-task-list` and always prints `total`, `skip` and `nextSkip`. Seven workspace kinds exist and none is documented. A script written from the documentation breaks when its folder becomes a workspace. None of these kinds has shipped, so 2.0 is the moment to settle it.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 `task list`, `draft list`, `search`, `doc list`, `doc search`, `decision list` and `decision search` print the same `kind` with `--json` in a project and at a workspace root.
- [x] #2 At a workspace root `total` and `nextSkip` appear only when `--skip` or `--max-count` cut the list, as documented for a project, and `skip` is not printed.
- [x] #3 An entry carries `project`, `treePath` and `projectName` exactly when the command ran across a workspace.
- [x] #4 CLI-INSTRUCTIONS.md describes one envelope per command and how to recognise a workspace result.
- [x] #5 Project-level JSON output is byte-for-byte unchanged.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. src/formatters/json-output.ts owns one envelope function per list and search command (taskListJson, draftListJson, searchJson, documentListJson, documentSearchJson, decisionListJson, decisionSearchJson). Each takes the already built entries and the list page, and prints schemaVersion, the command kind, the entries, and total and nextSkip only when the page is cut. The page becomes required: every caller passes one.
2. Move the workspace project fields (project, treePath, projectName) from subproject-read.ts into json-output.ts as toWorkspaceEntryJson(scope, entry), next to the entry and envelope types, so the envelope parameter types can say that a workspace entry is the project entry with those fields in front.
3. Project callers in src/cli.ts build entries with the existing entry builders and call the same envelope function; output stays byte for byte the same.
4. Workspace callers in src/commands/subproject-read.ts (including task list --watch) call the same envelope functions with workspace entries. This removes the seven workspace-* kinds and the always-present total, skip and nextSkip.
5. Tests: extend the workspace JSON test in src/test/workspace-list.test.ts to compare each workspace envelope with the project envelope and to check a cut workspace list; update the two kind assertions in src/test/cli-records-2-0.test.ts.
6. CLI-INSTRUCTIONS.md: one envelope per command at both levels, how to recognise a workspace result, and the paging sentence for all seven list and search commands.
7. Verify project-level output byte for byte with a before and after capture on a playground copy; run types, Biome, focused and full tests, codehygiene.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Each list and search command now has one envelope function in src/formatters/json-output.ts (taskListJson, draftListJson, searchJson, documentListJson, documentSearchJson, decisionListJson, decisionSearchJson). It takes the built entries and the list page. The project path in src/cli.ts and the workspace path in src/commands/subproject-read.ts (including task list --watch) both call it. The workspace project fields moved next to it as toWorkspaceEntryJson, so the entry types say that a workspace entry is the project entry with project, treePath and projectName in front.

Removed: the seven workspace-* kinds and the always-present total, skip and nextSkip at a workspace root. The page argument is now required, since every caller passes one.

CLI-INSTRUCTIONS.md: the paging sentence named only four commands, though project doc list, doc search and decision search already print total and nextSkip when cut. It now covers all seven.

Verification: before/after capture on a copy of the review playground. 40 project-level JSON outputs (20 commands, run in commerce/storefront-web and with --project storefront-web from the root) are byte-identical. Every workspace output keeps the same entries and now has the project kind; total and nextSkip appear only with a cut window.

Review fix: removed the ListEntryJson<T> union. It accepted the same values as T, so the compiler checked nothing about workspace entries. The envelope signatures now name the project entry type. The comment above the envelopes states the rule (a workspace entry is the project entry with project, treePath and projectName in front, built by toWorkspaceEntryJson) and names src/test/workspace-list.test.ts as the check.

codehygiene ran on json-output.ts, subproject-read.ts, cli.ts, workspace-list.test.ts and cli-records-2-0.test.ts. It flagged nothing on the changed lines; the findings in cli.ts and cli-records-2-0.test.ts are in untouched code.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
`task list`, `draft list`, `search`, `doc list`, `doc search`, `decision list` and `decision search` now print the same JSON envelope with `--json` in a project and at a workspace root. The `workspace-*` kinds are gone. At the root, `total` and `nextSkip` appear only when `--skip` or `--max-count` cut the list, and `skip` is never printed. Workspace entries keep `project`, `treePath` and `projectName` in front, so those fields are how a script recognises a workspace result.

One function per command in src/formatters/json-output.ts builds the envelope. Its signature names the entry a project prints. The project callers (src/cli.ts) and the workspace callers (src/commands/subproject-read.ts) both use it. Workspace callers add the project fields with toWorkspaceEntryJson. The compiler does not check that rule; src/test/workspace-list.test.ts does, as the comment above the envelopes says. CLI-INSTRUCTIONS.md describes one envelope per command, how to recognise a workspace result, and the paging rule for all seven commands. schemaVersion is unchanged (BACK-1052).

Verification: src/test/workspace-list.test.ts checks every command at the root against each project, with and without --skip 1. It failed before the change on the workspace-task-list kind. A before/after capture on a playground copy, repeated after rebasing onto 0d5efd2c, shows the 40 project-level outputs are byte-identical to the old CLI. bun run check:types and bun run check . pass. Focused tests pass (workspace-list, cli-records-2-0, cli-json-watch, cli-json-output, cli-search-command). Full bun run test on 0d5efd2c: 1910 pass, 3 fail, all in scripts/update-nix.test.cjs (known local Node v24 issue). codehygiene flagged nothing on the changed lines.
<!-- SECTION:FINAL_SUMMARY:END -->
