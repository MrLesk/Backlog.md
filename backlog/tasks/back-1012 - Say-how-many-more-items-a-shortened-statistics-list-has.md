---
id: BACK-1012
title: Say how many more items a shortened statistics list has
status: Done
assignee:
  - '@claude'
created_date: '2026-12-15T21:52:28Z'
updated_date: '2026-12-16T00:55:04Z'
field_updated_at:
  status: '2026-12-16T00:44:02.199Z'
  assignee: '2026-12-16T00:33:42.538Z'
  content: '2026-12-16T00:55:04.849Z'
labels: []
dependencies: []
references:
  - src/formatters/statistics-plain-text.ts
modified_files:
  - src/test/cli-and-workspace-statistics.test.ts
  - src/formatters/statistics-plain-text.ts
  - src/cli.ts
type: enhancement
ordinal: 591000
workflow_history:
  - at: '2026-12-15T21:52:29Z'
    status: To Do
  - at: '2026-12-16T00:33:42Z'
    from: To Do
    status: In Progress
  - at: '2026-12-16T00:43:54Z'
    checked: {ac: [1, 2, 3, 4, 5], dod: [1, 2, 3]}
  - at: '2026-12-16T00:44:02Z'
    from: In Progress
    status: Done
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
`backlog statistics --plain` prints a count and then a list that stops at a fixed length: "Proposed Decisions: 5" is followed by three decisions, "Drafts to Triage (6)" by five drafts. Nothing says that the list was cut, so a person or an agent reading the report takes the list as complete. The flags that show the rest exist already.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 With five proposed decisions the plain report lists three and then states that two more exist.
- [x] #2 Every list in the plain report that ends before its total states how many items are left.
- [x] #3 A list that is shown completely, by default or with --max-count, has no such line.
- [x] #4 With --skip the stated remainder counts only the items after the printed ones.
- [x] #5 The JSON report is unchanged.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Core lists are complete (every RankedTaskGroup has total === items.length; waiting lists hold every row), so only the plain formatter shortens them, with its own defaults and --max-count/--skip. The terminal and the browser cut with their own caps (not in scope), so there is no shared count to move into core: compute it once where the plain report shortens a list.
2. src/formatters/statistics-plain-text.ts: replace slicePlainItems with windowPlainItems, which returns the shown items and moreCount (items after the shown ones, so --skip only counts what follows). Add appendPlainList (one line per item, then "+N more" at the list indent) and joinPlainList (inline lists, "+N more" as the last entry). Every list in the report goes through them: unblockers, parents ready to close, questions, decisions, drafts, blocked, collision pairs, predicted overlaps, stale claims, overdue, portfolio, and the fixed-length By Type and Assignees breakdowns (these keep ignoring --max-count/--skip).
3. Regression test in src/test/cli-and-workspace-statistics.test.ts through computeProjectStatistics + formatStatisticsPlainText: five proposed decisions list three and "+2 more"; --max-count 5 has no line; --skip 1 says "+1 more", --skip 2 none; seven assignees end with "+1 more". Show it failing before the change.
4. JSON formatter untouched (AC5). Run types, Biome, focused tests, full suite, codehygiene.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Core lists are complete (every ranked group has total equal to its items; the waiting lists hold every row), so only the plain formatter shortens lists, with its own per-list lengths and --max-count/--skip. The terminal and the browser cut lists with their own caps, which this task does not change, so no count moved into core: the plain report computes it once, in windowPlainItems, where it shortens a list.
Every list in the plain report now prints through appendPlainList (one line per item, then "+N more" at the list indent) or joinPlainList (inline lists end with a "+N more" entry): unblockers, parents ready to close, questions, decisions, drafts, blocked, collision pairs, predicted overlaps, stale claims, overdue, portfolio, and the fixed-length By Type and Assignees breakdowns. Those two keep ignoring --max-count/--skip; a comment says so.
The JSON report does not call the plain formatter (statisticsJson in json-output.ts is untouched).
Checked with the source CLI in a scratch project (5 proposed decisions, 6 drafts, 7 assignees): default "+2 more" and "+1 more"; --max-count 6 shows all with no line; --skip 2 shows the last three decisions and four drafts with no line; Assignees ends with " · +1 more".
Verification: regression test "says how many more items follow a shortened list in the plain report" failed before the change (no "+2 more") and passes after; bun run check:types passes; bun run check . passes; focused statistics tests 38 pass; full bun run test 1929 pass, 13 skip, 3 fail (the known environment-only failures in scripts/update-nix.test.cjs).

Review round 1 (coordinator, from review-BACK-1012.md findings 1 to 4):
- By Type and Assignees follow --max-count with 6 as their default. They take only maxCount, not --skip, because each breakdown starts with its largest rows.
- An Open Questions row names its unit, "(+1 more question)" or "(+2 more questions)", so it does not read like the list-level "+N more" (which counts tasks there).
- The silent cut is now impossible by structure: appendPlainList and joinPlainList take the items, the default cap and the window options, and both print through plainListEntries, the one place that windows a list and adds "+N more". PlainListWindow and windowPlainItems are gone, so no function hands out a shortened list without its remainder.
- The statistics --max-count help says plain text shows a few items per list by default and to raise n to see more.
Rebased onto origin/main 0aaff31f. Checks: bun run check:types passes; bun run check . passes; focused statistics tests (cli-and-workspace-statistics, statistics, tui-statistics, statistics-tui-model) 38 pass. The regression test now also checks the question unit and that --max-count 7 shows all seven assignees. Full suite not rerun for this round (no shared file beyond the statistics help line changed).
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
`backlog statistics --plain` now says when a list stops before its end: after the shown items it prints "+N more", where N counts only the items after the printed ones (so --skip is respected). A list shown completely, by default or with --max-count, has no such line. Every list in the report prints through one helper that windows it and adds the remainder, so a list cannot be cut silently; inline lists (Parents Ready to Close, By Type, Assignees) end with a "+N more" entry. By Type and Assignees follow --max-count (default 6). An Open Questions row names its own unit ("+1 more question") so it is not confused with the list remainder. The --max-count help says plain text shows a few items per list by default. Core lists are already complete and the JSON report is unchanged. Regression test in src/test/cli-and-workspace-statistics.test.ts. Not changed: the terminal and browser Statistics views keep their own caps without a remainder line (seen in scoping, not in this task).
<!-- SECTION:FINAL_SUMMARY:END -->
