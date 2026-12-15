---
id: BACK-1004
title: >-
  Return the same compact JSON entries from workspace lists and search as from a
  project
status: Done
assignee:
  - '@claude'
created_date: '2026-12-15T21:52:19Z'
updated_date: '2026-12-15T22:54:35Z'
field_updated_at:
  status: '2026-12-15T22:16:01.307Z'
  assignee: '2026-12-15T21:59:50.017Z'
  content: '2026-12-15T22:54:35.732Z'
labels: []
dependencies: []
references:
  - src/commands/subproject-read.ts
  - src/formatters/json-output.ts
  - src/core/superproject-queries.ts
modified_files:
  - src/formatters/json-output.ts
  - src/core/task-detail.ts
  - src/cli.ts
  - src/core/superproject-queries.ts
  - src/commands/subproject-read.ts
  - src/ui/superproject-tui.ts
  - src/test/workspace-list.test.ts
  - src/test/cli-json-watch.test.ts
  - CLI-INSTRUCTIONS.md
type: bug
ordinal: 583000
workflow_history:
  - at: '2026-12-15T21:52:20Z'
    status: To Do
  - at: '2026-12-15T21:59:50Z'
    from: To Do
    status: In Progress
  - at: '2026-12-15T22:16:01Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3, 4, 5, 6], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Scripts and agents that read `backlog task list --json` get two different records for one task. In a project an entry is the documented compact summary of about 670 bytes. At a workspace root the same command prints the internal task object: `assignee` instead of `assignees`, the whole Markdown body in `rawContent` and an absolute `filePath`, about 2,200 bytes per task. `draft list --json` does the same, and `search --json` names the project `subproject` and prints each project's absolute directory. CLI-INSTRUCTIONS.md promises that raw Markdown and absolute paths are never exposed. A list holds summaries; details come from `task view`.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 At a workspace root, each `task list --json` entry has exactly the fields of the same task in its project's `task list --json`, plus `project`, `treePath` and `projectName`.
- [x] #2 At a workspace root, each `draft list --json` entry has exactly the fields of the same draft in its project's `draft list --json`, plus the same three project fields.
- [x] #3 At a workspace root, each `search --json` result has `type` and `data` exactly as in a project, plus the same three project fields, and no `subproject` or `root`.
- [x] #4 No workspace list or search JSON output contains raw Markdown or an absolute path, including with `--watch`, `--completed` and `--archived`.
- [x] #5 CLI-INSTRUCTIONS.md states which fields a workspace entry adds to the project entry.
- [x] #6 Every project-level JSON output, including `--project <id> task list --json`, is byte-for-byte unchanged.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. json-output.ts: export the project entry builders the workspace reuses (toTaskSummaryJson for tasks, toCompactTaskJson for drafts) and split the per-result builder out of searchJson as toSearchResultJson, so project output keeps the same code path.
2. Move the CLI helper that attaches readiness to search results (projectSearchTaskRows in cli.ts) next to loadTaskListItems in core/task-detail.ts, with its typed result, so project search and workspace search share it.
3. superproject-queries.ts: completed and archived workspace task rows get readiness from loadTaskListItems, like the project list; a workspace search hit keeps the project search result (with readiness) and its docsDir instead of a hand-built id/title/status row with subproject and root.
4. subproject-read.ts: build every workspace entry as the project fields (project, treePath, projectName) in front of the project entry; plain rows and the search TUI read id and title from the kept result. Envelopes stay as they are (BACK-1005).
5. CLI-INSTRUCTIONS.md: one sentence naming the fields a workspace entry adds.
6. Tests: workspace-list.test.ts compares each workspace entry of task list (active, --completed, --archived), draft list and search with its project entry plus the three fields, and checks no rawContent or temp path; the workspace watch test checks no rawContent.
7. Prove project-level JSON is byte for byte unchanged with a before/after capture on a playground copy; run types, Biome, focused and full tests, codehygiene.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Workspace task, draft and search JSON entries now come from the project builders (toTaskSummaryJson, toCompactTaskJson, toSearchResultJson in src/formatters/json-output.ts) with project, treePath and projectName in front, through one helper (projectFieldsJson in src/commands/subproject-read.ts) that the document and decision lists now share. Envelopes are unchanged (BACK-1005).
Completed and archived workspace rows get readiness from loadTaskListItems, the function the project list uses. A workspace search hit keeps its project search result; the readiness helper for search results moved from cli.ts to core/task-detail.ts (loadSearchListItems) so project and workspace search share it. Plain rows and the search TUI read id and title through searchResultLabel.
Evidence on a private copy of the review playground (8 projects, plus one completed task, one archived task and one archived draft added): 27 project-level JSON outputs before and after are byte-identical except clock-derived statistics fields (generatedAt, hour ages); workspace doc list, decision list, doc search, decision search and task view are byte-identical; workspace plain output of search, task list (incl. --completed, --archived), draft list, doc list and decision list is byte-identical. Every workspace entry of task list (active, --completed, --archived), draft list (incl. --archived), search, doc list, decision list, doc search and decision search equals the project entry from --project . in that project folder with the three fields in front, key order included. A --watch snapshot at the root equals the one-shot output. Search TUI checked in tmux: rows, task/decision/document previews, Enter opens a task in its project.
New test fails before the fix (rawContent) and passes after; the watch assertion too.

Review round: document and decision search entries now have one per-entry builder each (toDocumentSearchResultJson, toDecisionSearchResultJson in json-output.ts) shared by the project and workspace paths, like toSearchResultJson. The workspace-list test now covers all seven commands named in CLI-INSTRUCTIONS.md and compares serialized entries, so key order counts; moving the project fields behind the document search entry makes it fail.
Readiness for workspace search stays in the collector, with the reason at the call site, and the loadTaskListItems comment now names reads that already loaded the corpus. The search has already read each project's tasks, archived ones included, so plain rows and the search TUI pay only in-memory work (plain workspace search timed within noise with and without it). Deriving it only for JSON would need a second Core per project (a second disk read of every project), a Core handle on every row with group-and-reassemble code, or loose typing that could silently drop isReady.
Byte comparison rerun: project-level JSON and workspace doc/decision outputs unchanged, except clock-derived statistics hours.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
At a workspace root, task list --json, draft list --json and search --json now print the same compact entries as in a project, with project, treePath and projectName in front, instead of internal task objects with rawContent and absolute paths. Search results are { project, treePath, projectName, type, data } with no subproject or root. Each entry has one builder shared by the project and workspace paths (task, draft, search, document search and decision search results), and readiness for completed, archived and searched tasks comes from the same loaders the project path uses. CLI-INSTRUCTIONS.md states the three added fields.

Verification: the workspace-list test compares every workspace entry of the seven list and search commands with its project entry in exact key order and checks no rawContent or temp path (fails before the fix, passes after); the workspace watch test checks no rawContent; byte-for-byte before/after capture of 27 project-level JSON outputs on a playground copy (only clock-derived statistics fields differ); types and Biome pass; focused tests 161 pass across 10 files; full suite 1889 pass, 12 skip, 4 fail: the 3 known scripts/update-nix.test.cjs failures from local Node v24 and one ContentStore watcher timeout in src/test/content-store.test.ts under load that passes alone (3 of 3 runs).

Left for follow-ups as scoped: envelopes and kinds (BACK-1005), plain rows (BACK-1006), project labels such as [root] and --project <mid-level>.
<!-- SECTION:FINAL_SUMMARY:END -->
