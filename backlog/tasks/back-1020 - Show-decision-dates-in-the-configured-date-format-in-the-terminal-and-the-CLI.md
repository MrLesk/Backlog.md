---
id: BACK-1020
title: Show decision dates in the configured date format in the terminal and the CLI
status: To Do
assignee: []
created_date: '2026-12-15T21:52:36Z'
labels: []
dependencies: []
references:
  - src/ui/views/decisions-view.ts
type: bug
ordinal: 599000
workflow_history:
  - at: '2026-12-15T21:52:37Z'
    status: To Do
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
A person reading a decision in the terminal Decisions tab sees its date as the stored value, for example 2026-12-11T07:49:17Z. Task details in the same terminal show 2026-12-11 07:49 and follow the project's dateFormat setting, and so does the web decision reader. ADVANCED-CONFIG.md says dateFormat controls how dates are displayed in the web UI and the terminal UI, so the Decisions tab ignores a documented setting. `backlog decision view --plain` prints the same raw value, while `task view` follows dateFormat, which the project decided to honour in every display (BACK-421).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 With default settings the Decisions tab shows a decision's date as year-month-day and time, for example 2026-12-11 07:49, the same form as task details.
- [ ] #2 With dateFormat set to dd/mm/yyyy the same decision shows 11/12/2026 07:49.
- [ ] #3 A decision from an older repository whose date has no time shows the date alone, with no invented time.
- [ ] #4 The decision file on disk is unchanged.
- [ ] #5 `backlog decision view --plain` and the terminal previews that reuse its text show the date in the same form, and `--json` keeps the stored value.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 bun run check:types passes when TypeScript touched
- [ ] #2 bun run check . passes when formatting/linting touched
- [ ] #3 bun test (or scoped test) passes
<!-- DOD:END -->
