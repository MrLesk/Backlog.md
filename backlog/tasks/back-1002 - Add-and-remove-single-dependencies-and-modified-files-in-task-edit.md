---
id: BACK-1002
title: Add and remove single dependencies and modified files in task edit
status: To Do
assignee: []
created_date: '2026-12-15T21:52:16Z'
labels: []
dependencies: []
references:
  - src/cli.ts
  - src/utils/task-edit-builder.ts
  - src/core/backlog.ts
type: enhancement
ordinal: 581000
workflow_history:
  - at: '2026-12-15T21:52:17Z'
    status: To Do
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
People and agents who record progress with `task edit` can add one reference, doc, decision or label, but `--dep` and `--modified-file` only replace the whole list. Both shipped guides tell agents to read the task and send every modified file again after each change, and a forgotten entry is dropped with exit 0. An empty `--modified-file` or `--label` value reports success and changes nothing, the fault issue #839 fixed for `--dep`. Groma's live pins read the modified file list, so a dropped path moves a pin.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 `task edit <id> --add-dep <ids>` and `--remove-dep <ids>` change only the named dependencies, keep the others in place, and reject an unknown, self or cyclic dependency as `--dep` does.
- [ ] #2 `task edit <id> --add-modified-file <paths>` appends paths that are not recorded yet and leaves recorded paths where they are, and `--remove-modified-file <paths>` removes only the named paths.
- [ ] #3 `--clear-modified-files` and `--modified-file ""` empty the modified file list, and `--label ""` clears labels.
- [ ] #4 Combining a replace or clear flag with the add or remove flag of the same field fails with a message naming both flags and writes nothing.
- [ ] #5 `draft edit` accepts the same flags, and `--dep`, `--modified-file` and the "Updated task <id>" line behave as before.
- [ ] #6 `task edit --help`, `backlog agent-instructions task-execution` and `backlog instructions authoring` show adding one modified file instead of sending the whole list again.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 bun run check:types passes when TypeScript touched
- [ ] #2 bun run check . passes when formatting/linting touched
- [ ] #3 bun test (or scoped test) passes
<!-- DOD:END -->
