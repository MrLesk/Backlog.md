---
id: BACK-1006
title: >-
  Print the same task, draft and search rows in a workspace list as in a project
  list
status: Done
assignee:
  - '@claude'
created_date: '2026-12-15T21:52:21Z'
updated_date: '2026-12-16T01:39:07Z'
field_updated_at:
  status: '2026-12-16T01:39:07.620Z'
  assignee: '2026-12-16T00:50:47.599Z'
  content: '2026-12-16T01:39:07.620Z'
labels: []
dependencies:
  - BACK-1005
references:
  - src/commands/subproject-read.ts
modified_files:
  - src/formatters/list-row-plain-text.ts
  - src/cli.ts
  - src/commands/subproject-read.ts
  - src/core/superproject-queries.ts
  - src/test/workspace-list.test.ts
  - src/test/cli-records-2-0.test.ts
type: bug
ordinal: 585000
workflow_history:
  - at: '2026-12-15T21:52:23Z'
    status: To Do
  - at: '2026-12-16T00:50:47Z'
    from: To Do
    status: In Progress
  - at: '2026-12-16T01:05:34Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3, 4, 5], dod: [1, 2, 3]}
  - at: '2026-12-16T01:22:01Z'
    from: Done
    status: In Progress
  - at: '2026-12-16T01:39:07Z'
    from: In Progress
    status: Done
    checked: {ac: [6]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
A person or agent reading `backlog task list --plain` at a workspace root sees less than in a project. The workspace row has no task type and no acceptance-criteria progress, and the workspace search row has no priority and no relevance score, although the project rows show them. The rows are written twice, once for each level, so they drift apart. The workspace row should be the project row with the project in front.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 A task row in a workspace `task list --plain` shows the same facts as the project's flat row (priority, type, ID, title, status, acceptance-criteria progress) after the project tag.
- [x] #2 A workspace `search --plain` row shows the same facts as the project row, including the score, after the project tag and the record type.
- [x] #3 A workspace `draft list --plain` row shows the same facts as the project row after the project tag.
- [x] #4 Paging footers, `--count` and the empty-list messages keep working at a workspace root.
- [x] #5 Project-level plain output is unchanged.
- [x] #6 A workspace `doc list`, `decision list`, `doc search` and `decision search --plain` row shows the same facts as the project row after the project tag.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Move the project row formatters for tasks, drafts and search results (with the score and document row they use) out of src/cli.ts into one shared module, src/formatters/list-row-plain-text.ts. Rows come without indentation: a project list indents them under its headings, a workspace list puts the project tag (and for search the record type) in front.
2. src/cli.ts prints project lists with those formatters, byte for byte as before.
3. src/commands/subproject-read.ts prints workspace task rows as the flat project row (status on the row), draft rows as the project draft row and search rows as the project search row with the score, each after the tag. Remove the hand-built rows and the status field of searchResultLabel that only they read. Paging footers, --count and empty messages keep their code paths.
4. Test in its own describe block of src/test/workspace-list.test.ts: every workspace task, draft and search row equals the row the owning project prints, after the tag and record type.
5. Prove AC5 with a byte comparison of project-level task list, draft list, search, doc list, doc search and decision search outputs in a throwaway workspace and standalone project, before and after. Check AC4 at the workspace root by hand.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Workspace task, draft and search rows now come from the formatters project lists use (src/formatters/list-row-plain-text.ts): `[tag] <project flat task row>`, `[tag] <project draft row>`, `[tag] (type) <project search row with score>`. The hand-built workspace rows and the status field of searchResultLabel are gone.

Evidence:
- New test "workspace plain rows" in src/test/workspace-list.test.ts compares every workspace row with the row `--project <p>` prints, after the tag (and record type for search). It fails on the old CLI (BACKLOG_TEST_CLI_BUNDLE pointed at a HEAD copy: rows like `[api] WK-1 [To Do] (high) - Cart pricing`) and passes now.
- AC5: a throwaway workspace (root, api, shop, shop/web) plus a standalone project; 27 commands (task list with sort, paging, --count, --completed, --archived, filters, -p; draft list with --archived, paging, --count; search with --type, paging, --count, no match; doc list; doc search; decision list; decision search) run in each project folder, with --project api and with --project . from the root: 136 runs, stdout, stderr and exit code identical byte for byte before and after.
- AC4: at the workspace root the same capture shows paging footers, --count numbers, "No matching tasks across workspace projects." and "No matching results across workspace projects." unchanged; only row lines differ.

Consequence of AC2: a decision in workspace search no longer shows its status, because the project search row does not show it.
Not changed (outside the criteria): workspace doc list, decision list, doc search and decision search still build their rows in subproject-read.ts, and their score suffix there rounds to 2 decimals while project rows round to 3.

Round 2 (AC #6, widened after the cold review): the workspace `doc list`, `decision list`, `doc search` and `decision search` rows were also built a second time in src/commands/subproject-read.ts, and its own score suffix rounded to 2 decimals where projects use 3. src/formatters/list-row-plain-text.ts now also owns formatDecisionListRow, formatDocumentSearchRow and formatDecisionSearchRow; both levels call them, and the workspace doc list uses formatDocumentListRow. formatScoreSuffix and formatDocumentSearchLabels are gone, and formatSearchScore is private to the module. Workspace doc and decision search keep their heading and indentation; only the row content changed.

Evidence:
- Capture of 42 commands (the earlier ones plus doc and decision list and search with --archived, --max-count, --count, --search, --status, no match, and `search --type document,decision`) in a fixture with file documents, labels, archived records and a superseded decision, before (origin/main 3209f4a8) and after: all 633 project-level files are identical byte for byte. In the 126 workspace files every line that is not a row is identical and the row counts match. The only doc and decision changes are the scores, for example `[api] doc-2 - Api cart notes (path: Api-cart-notes.md, labels: (none)) [score 0.92]` became `[score 0.917]`, equal to the project row and to `search cart --type document`.
- The test "workspace plain rows" now also compares the four commands with `--project <p>` output. On the previous BACK-1006 commit it fails at `doc search` (`[score 0.90]` against `[score 0.899]`); now it passes.
- src/test/cli-records-2-0.test.ts: the two workspace score regexes now expect 3 decimals.

Not changed here: a decision's status in `search` rows (shipped project output; with the maintainer) and `search --priority` at a workspace root (BACK-1053).
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Workspace `task list`, `draft list`, `search`, `doc list`, `doc search`, `decision list` and `decision search` plain rows are now the project rows after the project tag (and, for `search`, the record type), so they show the same facts: task type, acceptance-criteria progress and due date in task rows, priority and score in search rows, and the 3-decimal score in doc and decision search rows (the workspace used to round to 2). The row formatters live in src/formatters/list-row-plain-text.ts, which both levels use; the hand-built copies in src/commands/subproject-read.ts and src/cli.ts are gone. Workspace doc and decision search keep their heading and indentation.

Verified: the workspace-list test "workspace plain rows" compares each workspace row of the seven commands with its project's row (it fails on the code before each change and passes now); project-level plain output is identical byte for byte for 42 list, search, doc and decision commands in a throwaway workspace and a standalone project (633 files); at the root, every line that is not a row is identical, so paging footers, --count and empty messages are unchanged; check:types, Biome and the focused tests pass. Full suite: only the three known environment-only update-nix failures plus two timeouts under heavy machine load, which pass when run alone.

Follow-up candidate: a decision's status in `search` rows (shipped project output, with the maintainer).
<!-- SECTION:FINAL_SUMMARY:END -->
