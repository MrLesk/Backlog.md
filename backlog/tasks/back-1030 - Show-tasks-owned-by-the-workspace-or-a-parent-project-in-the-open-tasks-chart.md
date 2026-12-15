---
id: BACK-1030
title: Show tasks owned by the workspace or a parent project in the open tasks chart
status: To Do
assignee: []
created_date: '2026-12-15T22:23:12Z'
labels: []
dependencies: []
references:
  - src/core/statistics.ts
  - src/core/statistics-model.ts
type: bug
ordinal: 609000
workflow_history:
  - at: '2026-12-15T22:23:14Z'
    status: To Do
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
In workspace Statistics, the chart 'Open tasks by project' draws only projects without children. Tasks owned by the workspace root or by a parent project such as commerce appear in no tile, so in the playground the tiles add up to 10 while the header says 13 open. Someone judging where open work sits gets a wrong picture. Core already knows each project that owns tasks.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 In workspace Statistics, the tiles of 'Open tasks by project' add up to the open task count in the header.
- [ ] #2 The workspace's own open tasks and each parent project's own open tasks have a tile named after that project.
- [ ] #3 In Statistics scoped to a parent project, the parent's own open tasks have a tile and the tiles add up to that view's open count.
- [ ] #4 No open task is counted in two tiles, and tiles of projects without children are unchanged.
- [ ] #5 The portfolio rows and filters are unchanged.
- [ ] #6 backlog statistics --json carries the per-project own open counts the chart draws.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 bun run check:types passes when TypeScript touched
- [ ] #2 bun run check . passes when formatting/linting touched
- [ ] #3 bun test (or scoped test) passes
<!-- DOD:END -->
