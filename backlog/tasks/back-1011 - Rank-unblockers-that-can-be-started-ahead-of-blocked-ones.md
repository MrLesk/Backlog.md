---
id: BACK-1011
title: Rank unblockers that can be started ahead of blocked ones
status: Done
assignee:
  - '@claude'
created_date: '2026-12-15T21:52:27Z'
updated_date: '2026-12-16T00:12:02Z'
field_updated_at:
  status: '2026-12-15T23:57:52.736Z'
  assignee: '2026-12-15T23:08:28.791Z'
  content: '2026-12-16T00:12:02.278Z'
labels: []
dependencies: []
references:
  - src/core/statistics.ts
  - src/formatters/statistics-plain-text.ts
  - src/ui/statistics-tui.ts
modified_files:
  - src/test/statistics.test.ts
  - src/core/statistics-model.ts
  - src/core/statistics.ts
  - src/formatters/statistics-plain-text.ts
  - src/ui/statistics-tui.ts
  - src/web/components/StatisticsSections.tsx
  - src/test/cli-and-workspace-statistics.test.ts
  - src/test/tui-statistics.test.ts
  - src/test/web-statistics-studio.test.tsx
  - src/ui/statistics-tui-model.ts
type: bug
ordinal: 590000
workflow_history:
  - at: '2026-12-15T21:52:28Z'
    status: To Do
  - at: '2026-12-15T23:08:28Z'
    from: To Do
    status: In Progress
  - at: '2026-12-15T23:23:35Z'
    checked: {ac: [1, 2, 3, 4, 5], dod: [1, 2]}
  - at: '2026-12-15T23:30:19Z'
    from: In Progress
    status: Done
    checked: {dod: [3]}
  - at: '2026-12-15T23:43:28Z'
    from: Done
    status: In Progress
  - at: '2026-12-15T23:57:52Z'
    from: In Progress
    status: Done
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The "Next" queue in Statistics lists the tasks whose completion frees the most work. A task that is itself blocked can lead that list, because the ranking looks at how many tasks it would free before it looks at whether it can be started. The plain report and the browser then label it with its status, for example "To Do", and the terminal labels an unblocker that is in progress as "blocked". A person or agent picking the top entry is sent to work that cannot start.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 In a chain where a ready task blocks a second task that alone blocks two more, the ready task is listed first in the CLI, the terminal and the browser.
- [x] #2 Among unblockers that can be worked on, the order stays as before: tasks made ready immediately, then downstream reach.
- [x] #3 An unblocker that waits on another task is shown as blocked in all three interfaces, not with its status name.
- [x] #4 An unblocker that is in progress or waits on an answer is never shown as blocked.
- [x] #5 Project and workspace reports order the same unblockers the same way.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Core (src/core/statistics-model.ts, src/core/statistics.ts): add UnblockerState ("waiting-on-answer" | "in-progress" | "ready" | "blocked") and a state field on UnblockerItem, derived once per unblocker. Precedence: an open question, then started work, then blocked or ready. So an unblocker that is in progress or waits on an answer is never labelled blocked.
2. Core: add waitsOnAnotherTask to UnblockerItem (not started and waits on an unfinished dependency, whatever the label says). One comparator, compareUnblockers, used by the project list and the workspace list: unblockers that wait on another task come after every unblocker that can be worked on; within each group the existing order holds (tasks made ready immediately, ready to start, downstream reach, direct dependents, ID). The workspace list gains the direct-dependents key it lacked.
3. Interfaces only map the state to their words: plain report (Waiting on answer / Ready now / Blocked / status), web row (existing i18n strings, blocked colour only for blocked), terminal bar chart (state always shown whole next to the +N ready count, danger colour only for blocked).
4. Terminal full layout: fitUnblockerChartRows in src/ui/statistics-tui-model.ts sets label and suffix widths from the chart's plot width, so the count and state word are never cut; titles and milestone names are shortened instead. Terminal compact layout: formatCompactUnblockerSignal names Blocked in the Signal column for blocked unblockers only.
5. Tests: core ranking chain (ready root first, blocked middle last, also when the middle task has an open question) for project and workspace with one shared expected order; state test for in-progress and waiting-on-answer unblockers; plain report and web checks; terminal screen-cell checks at 96 columns (with a Waiting on answer row and a long milestone name) and at 80x24.
6. Checks: check:types, check ., focused tests, full test suite, interactive terminal tests, codehygiene on changed lines.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Core derives one UnblockerState per unblocker (src/core/statistics-model.ts, unblockerState in src/core/statistics.ts) and a waitsOnAnotherTask flag. compareUnblockers orders the project and workspace lists: an unblocker that has not started and waits on another task ranks after every unblocker that can be worked on, whatever its label says. So a To Do task that waits on another task and also has an open question is labelled Waiting on answer but still ranks after the ready task that blocks it. The workspace list also uses the direct-dependents tie-break it lacked.
Interfaces only map the state to words: formatUnblockerState in src/formatters/statistics-plain-text.ts is shared by the plain report and the terminal; the web row maps it to existing i18n strings (stats.waitingOnYou, stats.readyNow, stats.blocked). The blocked colour is used only for the blocked state in the terminal and the web.
Terminal full layout: the bar chart right-aligns every suffix to the widest one and cuts what overflows, so fitUnblockerChartRows (src/ui/statistics-tui-model.ts) fits labels and suffixes to the plot width. Labels are never narrower than the widest task ID plus one column (and never below the chart's own minimum of 4), so IDs stay whole. The suffix is wide enough for every +N ready count and state word, and for milestone names up to two fifths of the plot, as far as the ID and the narrowest bar leave room. When even that is too narrow, only the in-progress status name (user text, like a milestone name) is shortened. Titles fill the rest up to the chart's own 38% label cap. Checked by a sweep from 96 to 210 columns with three in-progress status lengths (11, 28 and 39 characters): 1380 rows, each with its whole ID, count and state, and a long status shortened only when needed.
Terminal compact layout (under 96 columns or 28 rows): formatCompactUnblockerSignal shows "Blocked +N/M" without milestone names for a blocked unblocker, so the count stays whole in the 15-column Signal column up to two-digit ready counts and three-digit totals. Every other state shows "+N ready / M" with milestone names, as before; Waiting on answer and In Progress do not fit that column.
Manual check: scratch project with the chain; backlog statistics --plain lists TASK-1 Ready now, TASK-5 In Progress, TASK-2 Blocked; the browser Bottlenecks tab shows the same order with the blocked colour only on TASK-2.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Unblockers that can be worked on now rank ahead of unblockers that wait on another task, and every interface labels an unblocker by a state that core derives once.

Core: UnblockerItem.state (waiting-on-answer, in-progress, ready, blocked), with an unanswered question, then started work, taking precedence over blocked in the label. UnblockerItem.waitsOnAnotherTask drives the rank: one comparator, compareUnblockers, orders both the project and the workspace list, with unblockers that have not started and wait on another task after all others, then tasks made ready immediately, ready to start, downstream reach, direct dependents, ID. A waiting task that also has an open question is labelled Waiting on answer but still ranks after the task that blocks it.
Interfaces: the plain report and the terminal share formatUnblockerState; the web maps the state to existing i18n strings. The blocked colour is used only for blocked unblockers in the terminal and the web. The terminal bar chart fits its rows to the plot width (fitUnblockerChartRows), so from 96 columns every row shows its whole task ID, +N ready count and state word; titles, milestone names and, when needed, a long custom in-progress status name are shortened instead. The compact terminal grid (formatCompactUnblockerSignal) shows "Blocked +N/M" for blocked unblockers only.

Verification: new tests, each failing on the code before it: core ranking for project and workspace including the open-question variant, and states (statistics.test.ts); plain report (cli-and-workspace-statistics.test.ts); terminal screen cells at 96 columns with a Waiting on answer row and a long milestone name, again with a 39-character custom in-progress status, and at 80x24 with two-digit blocked counts (tui-statistics.test.ts); web row text and bar colour (web-statistics-studio.test.tsx). check:types, check . and the interactive terminal tests pass. Full suite: only the three known update-nix failures (Node v24 on this machine) plus file-watcher timing tests that pass alone. Checked by hand in a scratch project with the CLI report and the browser Bottlenecks tab, and in the terminal at 80 columns and by a sweep from 96 to 210 columns with three in-progress status lengths.

Limits: the compact terminal grid names only the Blocked state; Waiting on answer and In Progress do not fit its Signal column. Its blocked count stays whole up to two-digit ready counts and three-digit totals.
<!-- SECTION:FINAL_SUMMARY:END -->
