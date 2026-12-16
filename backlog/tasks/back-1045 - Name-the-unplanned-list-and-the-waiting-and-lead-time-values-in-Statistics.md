---
id: BACK-1045
title: Name the unplanned list and the waiting and lead-time values in Statistics
status: Done
assignee:
  - '@claude'
created_date: '2026-12-15T22:23:38Z'
updated_date: '2026-12-16T01:38:16Z'
field_updated_at:
  status: '2026-12-16T01:38:16.668Z'
  assignee: '2026-12-16T01:20:43.694Z'
  content: '2026-12-16T01:38:16.669Z'
labels: []
dependencies: []
references:
  - src/web/components/StatisticsSections.tsx
modified_files:
  - src/test/web-statistics-studio.test.tsx
  - src/web/components/StatisticsSections.tsx
type: enhancement
ordinal: 624000
workflow_history:
  - at: '2026-12-15T22:23:39Z'
    status: To Do
  - at: '2026-12-16T01:20:43Z'
    from: To Do
    status: In Progress
  - at: '2026-12-16T01:23:18Z'
    checked: {ac: [1, 2, 3, 4, 5]}
  - at: '2026-12-16T01:38:16Z'
    from: In Progress
    status: Done
    checked: {dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
On web Statistics, a list of tasks follows the Unplanned in-progress box with no caption, so readers guess what it lists. In each Portfolio row, ? 6 and 0d have no name, tooltip or accessible name, and readers mistake them for one question-age badge. They are the items waiting on you and the median lead time.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The task list after the Core Loop boxes has a visible caption naming unplanned in-progress tasks
- [x] #2 Screen readers announce that list by its caption
- [x] #3 The waiting count in a Portfolio row shows a tooltip and has an accessible name saying it is waiting on you
- [x] #4 The lead-time value in a Portfolio row shows a tooltip and has an accessible name saying it is the median lead time
- [x] #5 The period selector stays on Portfolio
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Delivery & rigor tab, Core Loop rigor section (src/web/components/StatisticsSections.tsx): put a visible caption above the task list that follows the three boxes, with the existing text stats.unplannedWip ("Unplanned in-progress"), styled like the "Parent tasks & subtasks" caption in the next section. RefTaskList gets an optional labelledBy prop that sets aria-labelledby on its list, so screen readers announce the list by that caption (id from useId).
2. Portfolio rows (PortfolioRow): the waiting link "? N" gets the tooltip stats.waitingOnYou and the accessible name "Waiting on you N" (aria-label on the link). The lead-time value "Nd" gets the tooltip stats.medianLeadTime and a screen-reader prefix with the same text (sr-only span, the pattern Statistics.tsx uses for "Created"), because a plain span takes no aria-label. Existing strings only, so no locale change.
3. The period selector stays on Portfolio: no change there.
4. Tests in src/test/web-statistics-studio.test.tsx: extend the Delivery tab check (list labelled by a visible "Unplanned in-progress" caption) and the workspace Portfolio check (tooltip and accessible name of both values; period buttons present on Portfolio). Show them failing first.
5. Browser check on a throwaway copy of the playground (port above 6500, --config to the worktree bunfig.toml, stop by PID). Types, Biome, focused tests, full suite once, codehygiene.
Base: the BACK-1013 branch (4e97fb68), because BACK-1013 has not landed; rebase onto main when it does.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Delivery & rigor tab, Core Loop rigor: the task list after the three boxes now has a visible caption, the existing string stats.unplannedWip ("Unplanned in-progress"), styled like the "Parent tasks & subtasks" caption in the next section. RefTaskList takes an optional labelledBy (the caption's id from useId) and sets it as aria-labelledby on its list, so screen readers announce the list by that caption. The other two RefTaskList uses are unchanged.

Portfolio rows: the waiting link keeps its visible "? N" and gets the tooltip "Waiting on you" and the accessible name "Waiting on you N" (aria-label, which a link supports). The lead-time value keeps its visible "Nd" and gets the tooltip "Median lead time" plus a screen-reader-only prefix with the same words (sr-only span, the pattern Statistics.tsx uses for "Created"), because a plain span takes no aria-label. Only existing strings are used, so no locale file changed. The period selector on Portfolio is untouched.

Tests in src/test/web-statistics-studio.test.tsx: the Delivery tab check finds the list whose aria-labelledby points at the "Unplanned in-progress" caption; the workspace Portfolio check reads the tooltip and accessible name of both values in the API Service row and that the period buttons are present. Both failed before the change (no labelled list; empty title on the waiting link) and pass after.

Browser: a copy of the playground workspace was served from source on port 6545 and stopped by its PID. Portfolio rows show "? 6" and "0d" as before; the links carry title "Waiting on you" and aria-label "Waiting on you 6"; the lead-time spans read "Median lead time 0d" to screen readers. The period buttons 14d, 30d, 90d and All stay on Portfolio. On Delivery & rigor the caption "Unplanned in-progress" stands above the five rows and names the list.

codehygiene flags JSX nesting depth on the lead-time span and the caption; the same region of the file was flagged before the change, and flattening the span would separate the screen-reader text from its value.

Base: the BACK-1013 branch, because BACK-1013 had not landed; first on 4e97fb68, then moved onto BACK-1013's round-1 commit dd119399 (itself on origin/main 26d5facf). Rebase onto main once BACK-1013 lands.

Checks: bun run check:types and bun run check . pass; web-statistics-studio and statistics tests: 29 pass. Full bun run test on dd119399 + this commit: 1952 pass, 13 skip, 3 fail, the known environment-only failures in scripts/update-nix.test.cjs.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Web Statistics: three values that readers had to guess now say what they are. On Delivery & rigor, the task list after the Core Loop boxes has the visible caption "Unplanned in-progress", and the list is named by it for screen readers (RefTaskList takes an optional labelledBy for aria-labelledby). In each Portfolio row the waiting link "? N" has the tooltip "Waiting on you" and the accessible name "Waiting on you N", and the lead-time value "Nd" has the tooltip "Median lead time" and the same words as screen-reader text. Visible text, links and the period selector on Portfolio are unchanged; only existing strings are used, so no locale changed.
<!-- SECTION:FINAL_SUMMARY:END -->
