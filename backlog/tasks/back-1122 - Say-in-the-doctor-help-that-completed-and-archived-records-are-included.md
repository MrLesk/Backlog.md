---
id: BACK-1122
title: Say in the doctor help that completed and archived records are included
status: Done
assignee:
  - '@claude'
created_date: '2026-12-24T17:40:13Z'
updated_date: '2026-12-24T17:52:05Z'
field_updated_at:
  content: '2026-12-24T17:52:05.842Z'
  status: '2026-12-24T17:52:05.842Z'
labels: []
dependencies: []
references:
  - https://github.com/MrLesk/Backlog.md/issues/1381
  - src/cli.ts
modified_files:
  - src/cli.ts
  - CLI-INSTRUCTIONS.md
priority: low
type: docs
ordinal: 687000
workflow_history:
  - at: '2026-12-24T17:40:16Z'
    status: In Progress
  - at: '2026-12-24T17:52:05Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3, 4], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Since 2.0 the `backlog doctor` help lists tasks, documents, decisions, drafts and dependencies. It does not say that completed and archived records are checked too, and that `--fix` can rename them. People who upgrade from 1.x are the most likely to need this. Until 1.54 the ID of an archived task could be used again, so an old archived task can share its ID with a task on the board. Backlog 2.0 then sends them to `doctor`. Reported in GitHub issue 1381.

The behavior is intended. BACK-719 made archived tasks keep their IDs and added them to the duplicate check. BACK-899 shortened the help and dropped the words "Active and archived task files".

`CLI-INSTRUCTIONS.md` has the same gap. It also says that a task on the board always keeps its ID, which is wrong when both files are on the board.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 `backlog doctor --help` says that completed and archived tasks, documents and decisions are included
- [x] #2 The `doctor` row in `CLI-INSTRUCTIONS.md` says that completed and archived records are included
- [x] #3 `CLI-INSTRUCTIONS.md` says that a task on the board keeps its ID over a completed or archived one, and no longer that it always keeps it
- [x] #4 What `doctor` checks and repairs stays the same
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Change the first sentence of the `doctor` help note in `src/cli.ts`. Keep the description, the options and the sentence about `--fix`.
2. Change the `doctor` row and the sentence about two records with one ID in `CLI-INSTRUCTIONS.md`.
3. Build outside the repository, read the help in a scratch project and run the `doctor` tests. Add no test, because only wording changes.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Compared `doctor` in the 2.0.6 code and in a build of this branch, in a scratch project with one duplicate each in `completed/`, `archive/tasks/`, `archive/docs/` and `archive/decisions/`. The preview, the `--fix` output and the files afterwards were identical. In all four cases the active record kept its ID and the completed or archived one got a new ID.

The help does not explain which record keeps its ID. The preview of plain `doctor` already names the file that gets the new ID, and the 1.55 help did not explain it either.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
The `doctor` help says again that completed and archived tasks, documents and decisions are included. The `doctor` row in `CLI-INSTRUCTIONS.md` says the same. The file no longer claims that a task on the board always keeps its ID. When both files are on the board, one of them gets a new ID.

Only wording changed. Verified with a build in a scratch project, the type check, Biome and the test suite. Two kinds of failures came up, and both also happen on unchanged `main`. One test in `scripts/update-nix.test.cjs` needs npm 12.2.0 or later and this machine has 11.21.3. Two file watcher tests in `content-store.test.ts` timed out once each while the machine was busy, and then passed three times in a row.
<!-- SECTION:FINAL_SUMMARY:END -->
