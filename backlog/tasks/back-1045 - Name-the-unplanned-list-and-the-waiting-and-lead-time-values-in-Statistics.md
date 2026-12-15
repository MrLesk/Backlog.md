---
id: BACK-1045
title: Name the unplanned list and the waiting and lead-time values in Statistics
status: To Do
assignee: []
created_date: '2026-12-15T22:23:38Z'
labels: []
dependencies: []
references:
  - src/web/components/StatisticsSections.tsx
type: enhancement
ordinal: 624000
workflow_history:
  - at: '2026-12-15T22:23:39Z'
    status: To Do
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
On web Statistics, a list of tasks follows the Unplanned in-progress box with no caption, so readers guess what it lists. In each Portfolio row, ? 6 and 0d have no name, tooltip or accessible name, and readers mistake them for one question-age badge. They are the items waiting on you and the median lead time.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The task list after the Core Loop boxes has a visible caption naming unplanned in-progress tasks
- [ ] #2 Screen readers announce that list by its caption
- [ ] #3 The waiting count in a Portfolio row shows a tooltip and has an accessible name saying it is waiting on you
- [ ] #4 The lead-time value in a Portfolio row shows a tooltip and has an accessible name saying it is the median lead time
- [ ] #5 The period selector stays on Portfolio
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 bun run check:types passes when TypeScript touched
- [ ] #2 bun run check . passes when formatting/linting touched
- [ ] #3 bun test (or scoped test) passes
<!-- DOD:END -->
