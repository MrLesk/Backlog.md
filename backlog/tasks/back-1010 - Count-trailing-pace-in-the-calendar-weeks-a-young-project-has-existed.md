---
id: BACK-1010
title: Count trailing pace in the calendar weeks a young project has existed
status: To Do
assignee: []
created_date: '2026-12-15T21:52:26Z'
labels: []
dependencies: []
references:
  - src/core/statistics-time.ts
type: bug
ordinal: 589000
workflow_history:
  - at: '2026-12-15T21:52:27Z'
    status: To Do
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Anyone who opens Statistics for a project younger than eight weeks can see a trailing pace of zero next to a window pace of five per week. The report drops the weeks before the project existed, which is sound, but it measures the project's age in rolling seven-day units while completions are grouped by calendar week. A project started on a Friday loses last week's completions from Monday until six days after its first task. A project started on a Monday gains an empty week from before it existed. The CLI, the terminal and the browser all show the wrong value, and forecasts use it.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A project whose first task was created on a Friday and that completed five tasks before Monday reports two weeks analysed and five completions when viewed on that Monday.
- [ ] #2 A project whose first task was created on a Monday reports one week analysed on the following Sunday.
- [ ] #3 Projects older than eight weeks and the combined workspace pace report the same values as before.
- [ ] #4 The CLI plain and JSON reports, the terminal and the browser show the corrected trailing pace without interface-specific changes.
- [ ] #5 The regression test takes its dates from the run clock and fails before the fix.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 bun run check:types passes when TypeScript touched
- [ ] #2 bun run check . passes when formatting/linting touched
- [ ] #3 bun test (or scoped test) passes
<!-- DOD:END -->
