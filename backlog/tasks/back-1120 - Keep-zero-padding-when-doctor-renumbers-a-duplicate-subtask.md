---
id: BACK-1120
title: Keep zero padding when doctor renumbers a duplicate subtask
status: Done
assignee:
  - '@claude'
created_date: '2026-12-24T17:33:16Z'
updated_date: '2026-12-24T17:41:51Z'
field_updated_at:
  status: '2026-12-24T17:41:51.400Z'
  content: '2026-12-24T17:41:51.400Z'
labels: []
dependencies: []
references:
  - https://github.com/MrLesk/Backlog.md/issues/1377
  - src/core/duplicate-task-repair.ts
modified_files:
  - src/core/duplicate-task-repair.ts
  - src/utils/prefix-config.ts
  - src/test/duplicate-task-repair.test.ts
priority: low
type: bug
ordinal: 687000
workflow_history:
  - at: '2026-12-24T17:33:19Z'
    status: In Progress
  - at: '2026-12-24T17:41:51Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3, 4], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
In projects with zero-padded IDs, `backlog doctor --fix` and the repair in the browser give a duplicate subtask a new ID without the leading zeros of its parent. With four digits, the second `TASK-0001.01` becomes `TASK-1.02` instead of `TASK-0001.02`. Links and commands still work, because IDs are compared without leading zeros. But the file name no longer matches its siblings, and new subtasks and dependencies copy the wrong spelling. Reported in GitHub issue 1377.

BACK-559 caused this. It made the repair take new IDs from one task snapshot, and the lookup of how the parent ID is stored was lost. v1.49.0 is the first release with the problem.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 With zero-padded IDs, the new ID and file name of a duplicate subtask keep the padding of its parent, for example TASK-0001.01 becomes TASK-0001.02
- [x] #2 The same holds for nested subtasks, for several copies of one subtask and for a copy in the archive
- [x] #3 When the parent is stored without padding, the new ID keeps that spelling, as creating a subtask does
- [x] #4 Duplicate top-level tasks and projects without padding get the same new IDs as before
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Add a regression test that fails first: two files with TASK-0002.01 and four-digit padding must give TASK-0002.02.
2. In allocateRepairId(), look up the parent ID as it is stored, as task creation does, and pass that to generateNextSubtaskId().
3. Say in the generateNextSubtaskId() docs that the new ID copies the spelling of the parent ID, because that is what the repair got wrong.
4. Run the checks. Then repeat the steps from the issue with a compiled build in scratch projects, in the CLI and in the browser.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
The new test failed before the fix with TASK-2.02 and passes with it.

Passing on the `parent_task_id` of the subtask unchanged is not enough. A duplicate file can write its parent ID in another way, and an existing test covers that. The repair therefore takes the ID from the parent's own file. If that file is gone, it uses `parent_task_id`.

`Core.allocateRecord()` has the same lookup for new subtasks. Moving it into `generateNextSubtaskId()` would make `prefix-config.ts` and `task-id.ts` import each other. The lookup stays with the two callers, and the docs of the function now say which spelling to pass.

Not changed on purpose: the heading in the duplicate warning shows the ID without zeros, because one group can hold several spellings of the same ID (BACK-516). IDs that an earlier repair wrote without zeros stay as they are. They keep working, and people can rename the file and change its `id` line by hand.

Checked with a compiled build in scratch projects, next to a build without the fix: the steps from the issue, three copies, a nested subtask, an own prefix, a parent stored without zeros, a parent whose file is gone, a duplicate top-level task and a project without padding. Also repaired a duplicate subtask in the browser.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
The repair of duplicate IDs now takes the parent ID from the parent's own file, as task creation does. A renumbered subtask keeps the zero padding: TASK-0001.01 becomes TASK-0001.02, in the ID and in the file name. The CLI and the browser share this code. Duplicate top-level tasks and projects without padding get the same IDs as before.

Verified with a new regression test, type check, Biome, a compiled build in scratch projects and the browser. The full suite passed except for one test in `scripts/update-nix.test.cjs`. It needs npm 12.2.0 or later and also fails on unchanged main on the same machine.
<!-- SECTION:FINAL_SUMMARY:END -->
