---
id: BACK-1014
title: Make the portfolio's All filter count projects like the header does
status: To Do
assignee: []
created_date: '2026-12-15T21:52:30Z'
labels: []
dependencies: []
references:
  - src/core/statistics-portfolio.ts
type: bug
ordinal: 593000
workflow_history:
  - at: '2026-12-15T21:52:31Z'
    status: To Do
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
In a workspace the Statistics header says "5 projects" and the first filter of the portfolio says "All 7". The header counts projects; the filter also counts the two parent rows that group them. The other filters (Healthy 3, Starved 2) count projects only, so "All" is the one that differs. The terminal and the browser share the rule and show the same mismatch.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 In a workspace with five projects under two parents, the All filter shows 5 in the browser and in the terminal.
- [ ] #2 All still lists the complete hierarchy including the parent rows.
- [ ] #3 The health filters and their counts are unchanged.
- [ ] #4 The count beside All equals the project count in the Statistics header for a workspace without failed mounts.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 bun run check:types passes when TypeScript touched
- [ ] #2 bun run check . passes when formatting/linting touched
- [ ] #3 bun test (or scoped test) passes
<!-- DOD:END -->
