---
id: BACK-1068
title: >-
  Count collisions, stale work and overdue tasks in words that agree with the
  number
status: To Do
assignee: []
created_date: '2026-12-16T01:23:34Z'
updated_date: '2026-12-16T01:24:15Z'
field_updated_at:
  content: '2026-12-16T01:24:15.528Z'
labels: []
dependencies:
  - BACK-1013
references:
  - src/web/components/Statistics.tsx
  - src/ui/statistics-tui.ts
  - src/ui/statistics-tui-model.ts
type: bug
ordinal: 647000
workflow_history:
  - at: '2026-12-16T01:23:45Z'
    status: To Do
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Browser Statistics' Execution risk tile prints "1 collisions" in English in every language, because the Now tiles build their text in Statistics.tsx instead of the locale files. The terminal Statistics prints "1 collisions" and "1 active pairs" too (statistics-tui-model.ts, statistics-tui.ts). The collision panel's new "N active" and "N predicted" chips from BACK-1013 already use singular and plural forms; the tiles and the terminal should read as naturally.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The browser Now tiles read naturally for 0, 1 and many in every shipped language.
- [ ] #2 The terminal Statistics collision counts read naturally for 0, 1 and many.
- [ ] #3 The numbers and what they count do not change.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 bun run check:types passes when TypeScript touched
- [ ] #2 bun run check . passes when formatting/linting touched
- [ ] #3 bun test (or scoped test) passes
<!-- DOD:END -->
