---
id: BACK-1002
title: Add and remove single dependencies and modified files in task edit
status: Done
assignee:
  - '@claude'
created_date: '2026-12-15T21:52:16Z'
updated_date: '2026-12-15T22:31:46Z'
field_updated_at:
  status: '2026-12-15T22:11:41.761Z'
  assignee: '2026-12-15T21:55:54.137Z'
  content: '2026-12-15T22:31:46.701Z'
labels: []
dependencies: []
references:
  - src/cli.ts
  - src/utils/task-edit-builder.ts
  - src/core/backlog.ts
modified_files:
  - src/test/cli-task-view-edit.test.ts
  - src/types/index.ts
  - src/core/backlog.ts
  - src/types/task-edit-args.ts
  - src/utils/task-edit-builder.ts
  - src/cli.ts
  - src/guidelines/cli-instructions/task-execution.md
  - src/guidelines/human-instructions/authoring.md
  - src/test/cli-draft-edit.test.ts
  - src/test/dependency.test.ts
type: enhancement
ordinal: 581000
workflow_history:
  - at: '2026-12-15T21:52:17Z'
    status: To Do
  - at: '2026-12-15T21:55:54Z'
    from: To Do
    status: In Progress
  - at: '2026-12-15T22:11:37Z'
    checked: {ac: [1, 2, 3, 4, 5, 6], dod: [1, 2, 3]}
  - at: '2026-12-15T22:11:41Z'
    from: In Progress
    status: Done
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
People and agents who record progress with `task edit` can add one reference, doc, decision or label, but `--dep` and `--modified-file` only replace the whole list. Both shipped guides tell agents to read the task and send every modified file again after each change, and a forgotten entry is dropped with exit 0. An empty `--modified-file` or `--label` value reports success and changes nothing, the fault issue #839 fixed for `--dep`. Groma's live pins read the modified file list, so a dropped path moves a pin.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 `task edit <id> --add-dep <ids>` and `--remove-dep <ids>` change only the named dependencies, keep the others in place, and reject an unknown, self or cyclic dependency as `--dep` does.
- [x] #2 `task edit <id> --add-modified-file <paths>` appends paths that are not recorded yet and leaves recorded paths where they are, and `--remove-modified-file <paths>` removes only the named paths.
- [x] #3 `--clear-modified-files` and `--modified-file ""` empty the modified file list, and `--label ""` clears labels.
- [x] #4 Combining a replace or clear flag with the add or remove flag of the same field fails with a message naming both flags and writes nothing.
- [x] #5 `draft edit` accepts the same flags, and `--dep`, `--modified-file` and the "Updated task <id>" line behave as before.
- [x] #6 `task edit --help`, `backlog agent-instructions task-execution` and `backlog instructions authoring` show adding one modified file instead of sending the whole list again.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Core: add addModifiedFiles and removeModifiedFiles to TaskUpdateInput. Apply references, documentation, decisions and modified files through one list edit helper in applyTaskUpdateInput (replace, then add entries not listed yet, then remove exact matches). Dependencies keep their validated path, which already supports add and remove.
2. Edit arguments: pass add and remove dependencies and modified files from TaskEditArgs through buildTaskUpdateInput; an empty modified file list clears.
3. CLI: --add-dep, --remove-dep, --add-modified-file, --remove-modified-file, --clear-modified-files on the shared edit command. Describe the list fields once in a table that drives validateTaskListFlags (clear conflicts, empty values, replace combined with add or remove). -l "" and --modified-file "" clear. Modified file flags stay one task only.
4. Help and guides: task edit example and list note, task-execution and authoring guide lines show --add-modified-file.
5. Tests: CLI regression test for add, remove, clear and conflicts on task edit; draft edit help lists the new flags.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
- `--add-dep` and `--remove-dep` reuse the core addDependencies and removeDependencies path, so unknown, self and cyclic entries fail exactly as with `--dep`.
- References, documentation, decisions and modified files now share one core list edit (`editStringList` in src/core/backlog.ts): replace, then add entries not listed yet, then remove exact matches.
- The CLI describes the dependency, reference, documentation, decision and modified-file flags once in `TASK_LIST_FIELDS`, which drives `validateTaskListFlags` including the replace-with-add-or-remove conflict that was written out per field before. Existing messages are unchanged (20 flag combinations compared with main); when one command has two conflicts, the first field in table order is reported.
- Behaviour changes: `task edit -l ""` and `--modified-file ""` now clear the list; `task create --modified-file ""` is rejected like `--dep ""`.
- Modified-file add, remove and clear stay one task only like `--modified-file`; `--add-dep` and `--remove-dep` work across several IDs like `--dep`.
- Left to BACK-1003: the CLI reference rows, the `--dep` line in the authoring guide and the written rule in help and records guide.

Review fixes:
- `--add-dep` compared stored dependencies by exact string, so a stored `task-2` plus `--add-dep task-2` wrote `[task-2, TASK-2]`. The add branch now compares by task identity like the remove branch; regression test in src/test/dependency.test.ts.
- `-l "" --clear-labels` no longer conflicts, matching `--ref "" --clear-refs`; covered in the clear test. `doc edit` keeps its own label checks and was not changed.
- Reworded the `editStringList` comment (only the new values are trimmed) and declared `CliFlag` once for PER_TASK_ONLY_EDIT_FLAGS and TASK_LIST_FIELDS.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Added `--add-dep`, `--remove-dep`, `--add-modified-file`, `--remove-modified-file` and `--clear-modified-files` to `task edit` and `draft edit`, and made `-l ""` and `--modified-file ""` clear their lists, so agents can record one changed file without resending the whole list. Core applies references, documentation, decisions and modified files through one list edit; the CLI validates the five list fields from one table, so replace or clear combined with add or remove fails before writing and names both flags.

Verification: new CLI tests in src/test/cli-task-view-edit.test.ts (add and remove keep other entries, unknown dependency writes nothing, `--modified-file` still replaces, empty values and clear flag empty the lists, four conflict cases leave the file unchanged; all failed before the change); draft edit help lists the flags; manual runs on tasks, drafts and batches; check:types, Biome, full suite 1892 pass with only the three known environment-only update-nix failures.

Follow-ups: BACK-1003 states the rule in help, guides and the CLI reference; Groma's own Backlog guide still tells agents to resend the full list.
<!-- SECTION:FINAL_SUMMARY:END -->
