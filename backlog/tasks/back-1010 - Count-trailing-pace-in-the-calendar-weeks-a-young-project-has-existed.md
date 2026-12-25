---
id: BACK-1010
title: Count trailing pace in the calendar weeks a young project has existed
status: Done
assignee:
  - '@claude'
created_date: '2026-12-15T21:52:26Z'
updated_date: '2026-12-15T22:30:55Z'
field_updated_at:
  status: '2026-12-15T22:06:26.362Z'
  assignee: '2026-12-15T21:56:26.892Z'
  content: '2026-12-15T22:30:55.884Z'
labels: []
dependencies: []
references:
  - src/core/statistics-time.ts
modified_files:
  - src/test/statistics.test.ts
  - src/core/statistics-time.ts
type: bug
ordinal: 589000
workflow_history:
  - at: '2026-12-15T21:52:27Z'
    status: To Do
  - at: '2026-12-15T21:56:26Z'
    from: To Do
    status: In Progress
  - at: '2026-12-15T22:06:22Z'
    checked: {ac: [1, 2, 3, 4, 5], dod: [1, 2, 3]}
  - at: '2026-12-15T22:06:26Z'
    from: In Progress
    status: Done
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Anyone who opens Statistics for a project younger than eight weeks can see a trailing pace of zero next to a window pace of five per week. The report drops the weeks before the project existed, which is sound, but it measures the project's age in rolling seven-day units while completions are grouped by calendar week. A project started on a Friday loses last week's completions from Monday until six days after its first task. A project started on a Monday gains an empty week from before it existed. The CLI, the terminal and the browser all show the wrong value, and forecasts use it.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 A project whose first task was created on a Friday and that completed five tasks before Monday reports two weeks analysed and five completions when viewed on that Monday.
- [x] #2 A project whose first task was created on a Monday reports one week analysed on the following Sunday.
- [x] #3 Projects older than eight weeks and the combined workspace pace report the same values as before.
- [x] #4 The CLI plain and JSON reports, the terminal and the browser show the corrected trailing pace without interface-specific changes.
- [x] #5 The regression test takes its dates from the run clock and fails before the fix.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Add a regression test in src/test/statistics.test.ts next to the workspace pace test: dates offset from the Monday of the run clock's current week, passed to computeProjectStatistics as referenceDate. Case A: first task created Friday, five completed Friday to Sunday, viewed Monday: 2 weeks, 5 completed. Case B: created Monday 00:00, viewed the following Sunday: 1 week. Run it and confirm it fails on main.
2. In trailingWeeklyCompletions (src/core/statistics-time.ts) replace the rolling seven-day lifespan with the index of the calendar week that holds the earliest created task, computed with the same week-index formula that places completions. Tasks created before the eight weeks count from week 0; no created date keeps only the current week.
3. Confirm the existing workspace pace test (projects older than eight weeks, combined calendar weeks) passes unchanged; interfaces read trends.trailingPace from core, so no interface change.
4. Run check:types, check, focused and full tests, then codehygiene on the changed lines.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Reproduced before the fix: the new regression test failed (Friday start viewed Monday: 1 week, 0 completed; Monday start viewed Sunday: 2 weeks). A copy of the review playground (first tasks Friday 2026-12-11, viewed Tuesday 2026-12-15) showed workspace trailing pace median 0/wk.
Fix: trailingWeeklyCompletions now finds the calendar week of the earliest created task with the same week index that places completions, so the project age and the completion buckets cannot disagree. Tasks created before the trailing weeks count from the oldest week; without any created date only the current week counts, as before. One TRAILING_WEEKS constant sets the number of weeks; the start Monday, the bucket count and the current-week index derive from it.
Projects older than eight weeks: the old rolling rule and the new rule give the same first week whenever the first task is more than 56 days old (checked with 200000 random clocks in a scratch script, 0 differences). The existing workspace pace test (two projects older than eight weeks plus one younger) passes unchanged. The workspace pace adds up the per-project series, so any workspace that contains a project younger than about seven weeks gets that project's corrected weeks, also next to older projects (example from review: a 90-day-old project plus one started on a Friday, viewed Monday: 3 completed before, 6 after, and 6 is right). A workspace whose projects are all older than eight weeks is unchanged.
Interfaces read trends.trailingPace from core: on the playground copy after the fix, CLI plain shows median 2.5/wk, JSON weeksAnalyzed 2 and totalCompleted 5, the web API and the Pulse & flow tab show "Trailing 8w median: 2.5/wk", and the terminal Statistics view shows "8w Med: 2.5/wk". No interface file changed.
Forecasts now use the real trailing average for young projects (playground "WIP in flight" 1.2w to 2.4w), the intended side effect named in the scope notes.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Trailing pace now counts a young project from the calendar week of its first task. The age used to be measured in rolling seven-day units while completions are grouped by ISO calendar week, so a project started on a Friday showed a pace of 0 from Monday on, and one started on a Monday gained an empty week from before it existed. The fix is in core only (src/core/statistics-time.ts): one week-index function places both completions and the first created task. Regression test in src/test/statistics.test.ts derives its dates from the run clock and failed before the fix. Projects older than eight weeks and the existing workspace pace test are unchanged. CLI, terminal and browser show the corrected value without changes.
<!-- SECTION:FINAL_SUMMARY:END -->
