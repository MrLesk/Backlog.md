---
id: BACK-865
title: Rebuild the Statistics page on the redesigned page patterns
status: Done
assignee:
  - '@claude'
created_date: '2026-12-01T21:43:00Z'
updated_date: '2026-12-02T00:39:36Z'
labels:
  - web
dependencies:
  - BACK-862
references:
  - src/web/components/Statistics.tsx
  - src/web/components/StatusMark.tsx
  - src/web/components/PriorityBars.tsx
  - src/web/components/TaskList.tsx
  - src/web/App.tsx
modified_files:
  - src/web/components/Statistics.tsx
  - src/web/App.tsx
  - src/test/web-statistics-task-links.test.tsx
  - src/web/lib/api.ts
type: enhancement
ordinal: 458000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The Statistics page kept the layout it had before the redesign and only took the new colors: a centered title with a subtitle that restates it, large tiles with decorative icons, status and priority shown as text pills with clock and star icons where the rest of the app uses the status mark and the priority bars, and Title Case headings. The numbers are right. The page should present them in the manner of the redesigned pages.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The page header matches the redesigned list pages: the title Statistics at the left on the shared page gutters, with no subtitle
- [x] #2 The totals are compact figures with mono numbers and no decorative icons
- [x] #3 The status breakdown uses the status marks in workflow order, and the priority breakdown uses the priority bars
- [x] #4 The recently created and recently updated lists use the look of a Tasks list row, open the task as a list row does, and show the compact date
- [x] #5 Every number equals the number the page shows today for the same project
- [x] #6 Headings use sentence case and no text repeats a heading
- [x] #7 At 390 px nothing scrolls sideways
- [x] #8 The page reads correctly in light and dark with the shared tokens only
- [x] #9 The existing Statistics tests pass, changed only where they named the old markup
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Phase 1 plan, waiting for review before any product code.

**Approach.** Rebuild `src/web/components/Statistics.tsx` in place from the pieces the redesigned pages already share. No new shared component, no change to shared components or CSS. Every number keeps its source: `getTaskStatistics` (`src/core/statistics.ts`), served by `/api/statistics`, or run in the browser for a static export. The page keeps computing what it computes today, with the same formulas: Remaining (`totalTasks - completedTasks`), each status and priority share (`Math.round(count / totalTasks * 100)`), which breakdown rows it lists (count above 0; the priorities, then No priority), and the stale and blocked lists cut to their first 3 rows with "N more".

**Structure after the change** (all in Statistics.tsx, small components defined at module level)
1. `Statistics`: `PageHeader` titled Statistics in every state (today it shows only once data is there). Below it: while loading, `LoadingSpinner` with the cycling message (same messages and timer; their three dots become an ellipsis, as on the other pages); on error one line, Failed to load statistics; without data, No statistics available; otherwise the content in a `@container`.
2. Totals: a wrapping row of `Figure`s, a mono number over its label: Total tasks, Completed, Remaining, Completion, Drafts. Under them the completion bar (`completionPercentage`), 6px high, ink on surface-2, hidden from screen readers because the figures carry the numbers. No cards, no icons.
3. Two pairs of sections, side by side from a 56rem page width (`@4xl`), stacked below it, the right one behind a line-soft divider: Status distribution | Priority distribution, then Recently created | Recently updated. Section titles are h2 in the `section-caption` style.
4. Breakdown rows (`ShareRow`): mark, name, count (mono), share (mono, ink-3), a small share bar; hairline rows (`border-line-soft`) on `panel-gutter`, as the Tasks list. Status rows: `StatusMark` (decorative, the name is printed), in workflow order: the configured statuses, then any status a task has that the configuration does not list, the order `sectionTasks` gives the Tasks list. Today the order is the key order of the JSON object, which puts number-like status names first. Priority rows: `PriorityBars` with the configured priorities and the configured spelling of each label, in the order of the response (configured, highest first, as today), then No priority. Share bars are ink, not teal: teal means work in motion, and these bars show the share of every status. A breakdown without rows (a project without tasks) says No tasks instead of leaving an empty section.
5. Task rows (`TaskRows`, `TaskRow`), in the look of a top-level Tasks list row (`TaskList.tsx`): `PriorityBars`, the ID in mono at the width of the list's longest ID, `StatusMark`, the title as a `TaskLink` (name from `taskLinkLabel`, full title as tooltip, cut with an ellipsis) followed by `OpenQuestionsMark`, and the compact `StoredDate` at the right with a screen-reader word (Created or Updated). A plain click elsewhere on the row opens the task with `useOpenTask`, guarded by `isTaskOpeningClick`; hover `bg-hover`. Module level, so a render keeps the link elements and focus returns to the link when the task closes. Recently created shows the created date, Recently updated the updated date (or the created one), as today. An empty list says None in the last 7 days.
6. Project health (h2): `Figure`s Average age (Nd), Stale (amber when above 0), Blocked (red when above 0). Below, as today only when there are any: Stale tasks (>30 days) (amber caption) | Blocked tasks (red caption), each with its first 3 `TaskRow`s and "N more". Stale rows show the updated date, blocked rows the created date, as today.

**Information and actions today, and where they go**
- Tiles Total Tasks, Completed, Completion, Drafts: figures with the same numbers.
- Overall progress bar: the completion bar under the figures. Its "N completed": the Completed figure, shown once. "N remaining": the Remaining figure.
- Status distribution (icon, pill, count, %, bar): status rows (mark, name, count, %, bar).
- Priority distribution (star icon, pill, count, %, bar, No Priority row): priority rows (priority bars, label, count, %, bar, No priority row).
- Recently created and Recently updated (a card per task: icon, title, ID, full date): task rows with the compact date; the full date stays on hover.
- "No recently created tasks" and "No recently updated tasks": None in the last 7 days (no longer repeats the heading).
- Project health "Avg age", "N stale", "N blocked": the Average age, Stale and Blocked figures. "All good!": shown by Stale 0 and Blocked 0.
- Stale and blocked lists with "+N more ... tasks": the same lists with "N more".
- Opening a task (the whole card was a TaskLink): the title link and the row click.
- Removed copy: the helper texts under the stale and blocked headings (they restate the headings), "This might take a while...", the line "Error loading statistics" that restated "Failed to load statistics", and the heading "Overall progress" (the bar sits with its figures).

**Files**
- `src/web/components/Statistics.tsx`: rebuilt as above.
- `src/web/App.tsx` (shared): the Statistics route passes `priorities={config?.priorities}`, which the priority bars and labels need for custom priorities, and drops the `tasks` prop the page never read.
- `src/test/web-statistics-task-links.test.tsx`: the existing test stays as it is (its link selector still holds). Added: a plain click elsewhere on a recent row opens the task; status rows follow the workflow when the response lists them in another order.

**Interactions**
- Title link: extends the Tasks list row title (`TaskLink`): a plain click opens the task over the page, Ctrl/Cmd-click and middle-click open a new tab.
- Row click: extends the Tasks list row click (`isTaskOpeningClick` with `useOpenTask`, the function App gives the Tasks list as `onOpenTask`). Difference from today: the whole card was the link, so a Ctrl-click anywhere opened a tab; now the title does, as on the Tasks list.
- The page changes no data, so it sends no mutation.

**Overview pattern for the totals: not followed.** The Overview line ("3 in progress · 57 to do · 138 done" with the segmented bar) summarizes each project in its card header. Here the status breakdown right below lists every status with its mark, count and share, so that line would print the same numbers twice; the totals are numbers the line does not have (total, completed, remaining, completion, drafts) and are the page's headline, so they read as figures rather than a 12px caption; and the segmented bar would mean taking the Overview's bar out of `WorkspaceOverview.tsx` into a shared component for a drawing the breakdown already gives. The completion bar takes the Overview bar's height and corners only.

**Acceptance criteria and evidence**
1. `PageHeader` in every state, on `panel-gutter`, no subtitle: rendered check.
2. `Figure`: mono numbers, no icons: rendered check.
3. `StatusMark` rows in workflow order (new test) and `PriorityBars` rows: rendered check.
4. `TaskRow`: existing link test, new row-click test, compact date: rendered check.
5. Same sources and formulas; the built app before and after on one scratch project (archived done work, stale and blocked tasks, custom priorities, a draft), every number compared.
6. Sentence case captions: Status distribution, Priority distribution, Recently created, Recently updated, Project health, Stale tasks (>30 days), Blocked tasks; no text restates a heading.
7. 390 px: figures wrap, names and titles cut with an ellipsis, pairs stack; checked at 390 px.
8. Shared tokens only (ink, ink-2, ink-3, line-soft, surface-2, hover, you, blocked; the marks bring accent-strong); checked in light and dark.
9. Existing Statistics tests pass unchanged.

**Checks**: `bun run check:types`, `bun run check .`, the focused test, the full `bun run test` compared with the known failures, then the built app in light, dark and at 390 px.

**Superseded in review** (details in the implementation notes): loading is one static status line, and an error offers Retry, instead of the timed messages; Project health shows its counts on one line instead of figures, stale in neutral ink, its two lists in fixed columns under plain-label headings; recently updated, stale and blocked rows show the last change through `TaskLastChange`; one ID column width serves every list; the completion bar is as wide as the figures; `BrowserStatistics` is exported from `src/web/lib/api.ts`.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Phase 2, implemented as planned, with these review answers applied:
- Project health shows its counts on one line, "31d average age · 5 stale · 4 blocked", the way the old health row did, not as figures. getTaskStatistics keeps at most five stale and five blocked tasks, so those counts stop at five and must not read as totals; the code says so where they are drawn. Stale and blocked lists still appear only when they have tasks.
- Priority bars and the open-questions mark on the task rows, and priority labels in their configured spelling: done.

Details settled while building:
- The totals band closes with a hairline, so the column divider of the section pairs starts on a line instead of under the completion bar.
- The report container is `relative`, as in TaskList, so the rows' screen-reader-only date words stay inside it.
- The loading effect keeps its messages and 800ms timer; it now also stops the timer when the request fails.
- The error line keeps the header above it and has role="alert", as on Docs and Decisions.

Evidence:
- Every number compared on one scratch project (archived done work, an unlisted status, five priorities, stale, blocked and recent tasks, an open question, drafts), with builds from before and after the change: 24 of 24 values equal (totals, remaining, completion, every status and priority count and share, average age, stale and blocked counts, "+N more", and the task IDs of every list).
- New test: status rows follow the workflow when the response lists them in another order; against the old page a markup-neutral copy of it fails on the order. New test: a plain click elsewhere on a row opens the task. The existing link test passes unchanged.
- Headless Chrome on the built app: nothing scrolls sideways at 1440 and 390 px in light and dark; rows hover with the hover token; the title link shows the focus ring; a row click and a link click open the task over the page; closing it returns focus to the link; loading and error states keep the header; an empty project and a project with only a blocked task render their one-line empty states and a single list without a divider.
- Checks: `bun run check:types` and tsc pass; `bun run check .` passes; the focused tests (page, core statistics, statistics endpoint) pass, 21 of 21. Full `bun run test`: 3778 pass, 13 skip, 24 fail, 3 errors. The 24 are the known failures of a single-process run on this machine (3 in update-nix, 18 in the decision archive and create-preserves files after offline-mode leaks DEBUG, 3 server tests timing out under load); the 3 errors are socket hang-ups from those server tests. The failing server and CLI files pass on their own (28 and 70 tests).

Review round 1, applied:
- Recently updated, stale and blocked rows show when the task last changed through TaskLastChange, as the Tasks list does; Recently created keeps the created date its heading names.
- One ID column width, from every task shown on the page, for all task lists, so their titles line up.
- Loading is one static "Loading statistics…" line with role="status"; the timed messages, their state and their timer are gone. The error line offers Retry, as Docs does; it requests the statistics again without leaving the page.
- Stale counts and the stale heading are neutral (ink-2); blocked stays red.
- The completion bar is as wide as the figures row, and the figures are 18 px.
- Project health: the stale and blocked lists keep their columns, stale left and blocked right, also when only one has tasks; their headings are plain labels under the Project health caption, as the fields of a Properties box are.
- The priority marks of the breakdown are hidden from screen readers, as the status marks are.
- The isLoading and top comments are corrected; the unreachable "No statistics available" branch is removed; BrowserStatistics is exported from src/web/lib/api.ts and used by the page and its test.

Evidence: `bun run check:types`, tsc, `bun run check .` and the focused tests (21) pass. In headless Chrome on the built app: the loading line has role="status"; the error offers Retry, which loads the page; rows hover; the title link shows its focus ring; a row click and a link click open the task, and closing it returns focus to the link; nothing scrolls sideways at 1440 and 390 px in light and dark on the three scratch projects; the 24 compared values are still equal to the old page's.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Rebuilt the Statistics page on the redesigned page patterns. The shared page header shows the title in every state. Totals are mono figures with a completion bar as wide as them. The status and priority breakdowns use the status marks, in workflow order, and the priority bars. Recent, stale and blocked tasks are rows in the look of the Tasks list that open the task as a list row does, with the compact date: the created date under Recently created, the last change (`TaskLastChange`) elsewhere. Project health keeps its counts and lists. Loading is one status line, and an error offers Retry. App passes the configured priorities instead of the unused tasks, and `BrowserStatistics` is exported from `src/web/lib/api.ts`.

Verification: on one scratch project the builds from before and after the change show the same 24 numbers and task lists. New tests cover the workflow order (it fails on the old page) and opening a task from a row. In headless Chrome at 1440 and 390 px, light and dark: nothing scrolls sideways; hover, the focus ring, opening and closing a task with focus returning to its link, loading, error and Retry, and an empty and a blocked-only project all work. `bun run check:types`, `bun run check .` and the focused tests pass; the full suite shows only the known failures of this machine.

Limitations: getTaskStatistics keeps at most five stale and five blocked tasks, so those counts stop at five (shown as before, never as totals). Statistics counts archived done work, so its done count differs from the Overview's. One shared task row for Statistics, Drafts and Milestones is a possible follow-up.
<!-- SECTION:FINAL_SUMMARY:END -->
