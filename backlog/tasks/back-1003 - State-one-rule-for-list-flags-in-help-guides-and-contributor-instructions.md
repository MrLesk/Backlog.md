---
id: BACK-1003
title: State one rule for list flags in help, guides and contributor instructions
status: Done
assignee:
  - '@claude'
created_date: '2026-12-15T21:52:17Z'
updated_date: '2026-12-15T23:37:02Z'
field_updated_at:
  status: '2026-12-15T23:22:11.116Z'
  assignee: '2026-12-15T23:03:55.459Z'
  content: '2026-12-15T23:37:02.255Z'
labels: []
dependencies:
  - BACK-1002
references:
  - src/cli.ts
  - src/guidelines/cli-instructions/records.md
  - CLI-INSTRUCTIONS.md
modified_files:
  - src/test/cli-init-create.test.ts
  - src/cli.ts
  - src/guidelines/cli-instructions/records.md
  - CLI-INSTRUCTIONS.md
  - src/guidelines/human-instructions/authoring.md
  - completions/EXAMPLES.md
  - src/completions/command-structure.ts
  - src/completions/helper.test.ts
  - AGENTS.md
type: enhancement
ordinal: 582000
workflow_history:
  - at: '2026-12-15T21:52:19Z'
    status: To Do
  - at: '2026-12-15T23:03:55Z'
    from: To Do
    status: In Progress
  - at: '2026-12-15T23:22:09Z'
    checked: {ac: [1, 2, 3, 4, 5, 6, 7], dod: [1, 2, 3]}
  - at: '2026-12-15T23:22:11Z'
    from: In Progress
    status: Done
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Each list field on `task edit` got its flags after a separate issue, so no page says how list flags behave. The public CLI reference labels `--dep`, `--plan` and `--notes` as "Add" although they replace, and `task create --help` calls `--acceptance-criteria` an alias for `--ac` although on edit one replaces and the other appends. Users keep reporting the resulting data loss (#794, #856, #1027, #1169). Contributors have no written rule either, so the next list field can deviate again. Labels are the one create list flag spelled in the plural (`--labels`, while edit says `--label`); the maintainer decided on 2026-12-15 that `--label` is the spelling everywhere, with `--labels` still accepted on create commands for existing scripts, so the rule has no exception.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 `task edit --help` and `draft edit --help` state in one note that the plain flag replaces the list and `""` clears it, `--add-*` and `--remove-*` change single entries, and `--clear-*` empties it.
- [x] #2 The same note names the exceptions: checklists append with `--ac` and `--dod` and address items by index, and `-a` replaces the whole assignee list.
- [x] #3 `task create --help` no longer describes `--acceptance-criteria` as an alias for `--ac`.
- [x] #4 `backlog agent-instructions records` states the rule once for every task and draft list field instead of only for docs and decisions.
- [x] #5 The public CLI reference labels every replacing example as replace or set, and shows the add flags for dependencies and modified files.
- [x] #6 The contributor instructions state the rule and its exceptions for new commands.
- [x] #7 `task create`, `draft create`, `doc create` and `doc adopt` accept `--label` as the edit commands do, `--labels` keeps working on them, and help and guides spell the option `--label` or `-l`.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Create commands: task create, draft create, doc create and doc adopt declare -l, --label like the edit commands. --labels stays accepted as a hidden older spelling, read together with --label through one helper, so help shows one spelling. Help text says "set".
2. task create help: --acceptance-criteria sets the criteria instead of being called an alias for --ac. Correct the TASK_LIST_FIELDS comment that names --labels as the create spelling.
3. task edit and draft edit help: rewrite the shared EDIT_LIST_MUTATION_NOTE as one statement of the rule (plain flag replaces and "" clears, --add-*/--remove-* change single entries, --clear-* empties, no mixing) with the exceptions (checklists append with --ac/--dod and use indexes, -a replaces all assignees).
4. records agent guide: one statement of the rule for every task, draft and document list instead of docs and decisions only.
5. CLI-INSTRUCTIONS.md: state the rule once under Task Management, relabel every replacing example as replace or set, add --add-dep and --add-modified-file rows. Authoring guide: --add-dep for an existing task. completions/EXAMPLES.md: --label.
6. AGENTS.md: contributor bullet in Product and public contracts with the rule, its exceptions and where it is stated.
7. Test: CLI test that --label and --labels both set labels on the four create commands (fails before the change).
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
- Create commands: `task create`, `draft create`, `doc create` and `doc adopt` declare `-l, --label`. `--labels` stays accepted as a hidden older spelling (`olderLabelsSpelling` in src/cli.ts) and is read together with `--label` through `labelOptionValues`, the same way create already merges `--depends-on` and `--dep`. Help shows only `--label`.
- Shell completion now leaves hidden options out, as it already did for hidden commands, so `task create --la<TAB>` offers only `--label`.
- `task create --help` says `--acceptance-criteria` sets the criteria instead of calling it an alias for `--ac`.
- The TASK_LIST_FIELDS comment no longer names `--labels` as the create spelling; it now says why labels keep their own checks (moving them would change their messages and make `-l ""` an error on create).
- One rule, stated per surface: the shared `task edit`/`draft edit` help note, the records agent guide, a paragraph in CLI-INSTRUCTIONS.md, and a contributor bullet in AGENTS.md that also says where a new list field must be named.
- CLI-INSTRUCTIONS.md: replacing rows relabelled (assignees and labels, decisions, modified files, plan, notes, final summary, deps, doc content and labels, decision sections); rows added for `--add-dep`, `--remove-dep`, `--clear-deps`, `--add-modified-file` and `--append-plan`. Authoring guide shows `--add-dep` for an existing task.
- No list behaviour changed; the only new behaviour is `--label` on the four create commands.

Review fixes (rebased onto origin/main 0d5efd2c):
- Comments are a list too and `--comment` only appends, so the exceptions are now checklists, assignees and comments in all four statements: AGENTS.md, EDIT_LIST_MUTATION_NOTE, the records guide and CLI-INSTRUCTIONS.md.
- AGENTS.md now says new task and draft list fields go in TASK_LIST_FIELDS and that labels keep their own checks (pointing to that comment), instead of claiming every list field is in the table.
- `task create --ref` help says "set references" instead of the edit wording "add". The other create list flags already said set, alias, link or record; `--ac` and `--dod` keep "add" because they are the checklist add flags.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Stated one rule for list flags and made the label option `--label` everywhere. `task edit --help` and `draft edit --help` share one note: the plain flag replaces the list and `""` clears it, `--add-*` and `--remove-*` change single entries, `--clear-*` empties it. The note names three exceptions: checklists (`--ac`, `--dod`, items addressed by index), assignees (`-a` replaces all) and comments (an append-only log written with `--comment`). The records agent guide states the same rule once for every task, draft and document list. CLI-INSTRUCTIONS.md states it under Task Management and labels every replacing example as replace or set, with rows for `--add-dep` and `--add-modified-file`. AGENTS.md gives contributors the rule, the same exceptions, where new task and draft list fields go (TASK_LIST_FIELDS; labels keep their own checks) and where a new field must be named. `task create --help` no longer calls `--acceptance-criteria` an alias for `--ac`, and its `--ref` now says set. `task create`, `draft create`, `doc create` and `doc adopt` accept `-l, --label`; `--labels` keeps working but is hidden from help and completion. Refs #794.

Verification: new CLI test in src/test/cli-init-create.test.ts (`--label` plus `--labels` on all four create commands; failed before with "unknown option '--label'"); completion test in src/completions/helper.test.ts extended (failed before by offering `--labels`); help and guide output checked by hand, including that the help note, records guide, CLI reference and AGENTS.md name the same exceptions (AC6); check:types, Biome, codehygiene clean; focused tests pass after the rebase; full suite 1910 pass, 12 skip, 4 fail: the 3 known environment-only failures in scripts/update-nix.test.cjs and one file-watcher wait in src/test/core-records-lifecycle.test.ts that timed out under machine load and passes alone (12 pass).
<!-- SECTION:FINAL_SUMMARY:END -->
