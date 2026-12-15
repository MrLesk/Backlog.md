---
id: BACK-1013
title: Count active collisions and predicted overlaps separately in web Statistics
status: To Do
assignee: []
created_date: '2026-12-15T21:52:29Z'
labels: []
dependencies: []
references:
  - src/web/components/StatisticsSections.tsx
type: bug
ordinal: 592000
workflow_history:
  - at: '2026-12-15T21:52:30Z'
    status: To Do
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The browser's Statistics page shows two different collision counts for the same project. The tile on the first tab says 0 collisions, while the panel "Concurrent file collisions" shows 1, because the panel adds predicted overlaps (open tasks that will touch the same file) to the count of active collisions (in-progress tasks on the same file). Core, the plain report and the terminal keep the two apart, so only the browser panel mixes them under one title.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 With no active collision and one predicted overlap, the panel no longer shows a collision count of 1; active collisions and predicted overlaps are counted separately.
- [ ] #2 The active collision count in the panel equals the count in the "Execution risk" tile.
- [ ] #3 Every other number, list and link on the page is unchanged.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 bun run check:types passes when TypeScript touched
- [ ] #2 bun run check . passes when formatting/linting touched
- [ ] #3 bun test (or scoped test) passes
<!-- DOD:END -->
