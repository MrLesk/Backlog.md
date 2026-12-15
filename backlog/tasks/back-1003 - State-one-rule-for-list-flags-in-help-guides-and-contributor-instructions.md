---
id: BACK-1003
title: State one rule for list flags in help, guides and contributor instructions
status: To Do
assignee: []
created_date: '2026-12-15T21:52:17Z'
updated_date: '2026-12-15T22:24:09Z'
field_updated_at:
  content: '2026-12-15T22:24:09.172Z'
labels: []
dependencies:
  - BACK-1002
references:
  - src/cli.ts
  - src/guidelines/cli-instructions/records.md
  - CLI-INSTRUCTIONS.md
type: enhancement
ordinal: 582000
workflow_history:
  - at: '2026-12-15T21:52:19Z'
    status: To Do
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Each list field on `task edit` got its flags after a separate issue, so no page says how list flags behave. The public CLI reference labels `--dep`, `--plan` and `--notes` as "Add" although they replace, and `task create --help` calls `--acceptance-criteria` an alias for `--ac` although on edit one replaces and the other appends. Users keep reporting the resulting data loss (#794, #856, #1027, #1169). Contributors have no written rule either, so the next list field can deviate again. Labels are the one create list flag spelled in the plural (`--labels`, while edit says `--label`); the maintainer decided on 2026-12-15 that `--label` is the spelling everywhere, with `--labels` still accepted on create commands for existing scripts, so the rule has no exception.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 `task edit --help` and `draft edit --help` state in one note that the plain flag replaces the list and `""` clears it, `--add-*` and `--remove-*` change single entries, and `--clear-*` empties it.
- [ ] #2 The same note names the exceptions: checklists append with `--ac` and `--dod` and address items by index, and `-a` replaces the whole assignee list.
- [ ] #3 `task create --help` no longer describes `--acceptance-criteria` as an alias for `--ac`.
- [ ] #4 `backlog agent-instructions records` states the rule once for every task and draft list field instead of only for docs and decisions.
- [ ] #5 The public CLI reference labels every replacing example as replace or set, and shows the add flags for dependencies and modified files.
- [ ] #6 The contributor instructions state the rule and its exceptions for new commands.
- [ ] #7 `task create`, `draft create`, `doc create` and `doc adopt` accept `--label` as the edit commands do, `--labels` keeps working on them, and help and guides spell the option `--label` or `-l`.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 bun run check:types passes when TypeScript touched
- [ ] #2 bun run check . passes when formatting/linting touched
- [ ] #3 bun test (or scoped test) passes
<!-- DOD:END -->
