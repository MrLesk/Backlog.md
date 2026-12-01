---
id: BACK-861
title: Show the compact date on the decision log, the Overview and Board cards
status: Done
assignee:
  - '@claude'
created_date: '2026-12-01T21:42:45Z'
updated_date: '2026-12-01T23:59:49Z'
labels:
  - web
dependencies:
  - BACK-857
references:
  - src/web/components/StoredDate.tsx
  - src/web/components/DecisionLog.tsx
  - src/web/components/WorkspaceOverview.tsx
  - src/web/components/TaskCard.tsx
modified_files:
  - src/test/web-decision-log.test.tsx
  - src/test/web-workspace-overview.test.tsx
  - src/test/web-task-card-dates.test.tsx
  - src/web/components/DecisionLog.tsx
  - src/web/components/WorkspaceOverview.tsx
  - src/web/components/TaskCard.tsx
  - src/web/components/TaskLastChange.tsx
  - src/web/components/TaskList.tsx
type: enhancement
ordinal: 454000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Lists show dates in one compact form: today, yesterday, a number of days up to a week, then the date without a time, with the full stored value on hover. The Tasks list and the documents index follow it. Three places do not. The decision log prints the full date and time, which wraps onto two lines in its narrow column. The Waiting for you rows of the Overview print the raw stored date and ignore the configured date format. A Board card prints the created date and the updated date side by side, so a task created today reads "today Updated: today".
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Decision log rows show the date of the decision in the compact form on one line
- [x] #2 Waiting for you rows on the Overview show their dates in the compact form and follow the configured date format of the project
- [x] #3 A Board card shows one date, the last change of the task in the compact form, as the List row does; the due date stays as it is
- [x] #4 Each compact date keeps the full stored value on hover, as in the Tasks list
- [x] #5 Tests cover the three places
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Decision log: render the row date with StoredDate compact. Check in the browser that the 96px Date column keeps each row on one line and stays aligned with its header at narrow, medium and wide widths.
2. Overview, Waiting for you: let WaitingCells render every row's date as a label (asked, proposed, oldest) followed by StoredDate compact in the project's dateFormat, so the proposed-decision and drafts rows show their dates the way the question entries do.
3. Board card: replace the created date and the Updated pair with one compact date of the task's last change (updatedDate, else createdDate). Move the List row's last-change cell (screen-reader label Updated plus the compact date) into a shared TaskLastChange component next to TaskBranch and TaskTags, used by both the List row and the card, each in its own wrapper. The due date stays.
4. Tests: extend web-decision-log, web-workspace-overview and web-task-card-dates with dates derived from the run clock and assertions that fail on the old output.
5. Run check:types, check ., the focused tests and the full suite, then commit.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Implemented the three date cells with StoredDate compact: decision log rows, the proposed-decision and drafts rows of Waiting for you (with the project's dateFormat, keeping the words proposed and oldest), and one last-change date on Board cards (updatedDate, else createdDate, with the screen-reader label Updated as in a Tasks list row). The card's two-date group and its comment were removed as obsolete; the due date line is unchanged.

Tests extended with clock-derived dates: web-decision-log (a decision from today reads today, hover is the stored UTC value), web-workspace-overview (rows read asked 3d ago, proposed yesterday, oldest dd/mm/yyyy with a configured dateFormat), web-task-card-dates (the footer holds one date, the last change, for each compact rule). All seven new or changed assertions failed on the old output (todayUpdated: today, proposed 2026-11-30, oldest 2026-10-22, 2026-12-01 22:32) and pass now.

Rendered check on a scratch workspace served by this branch: decision log Date column stays 96px; widest compact text (22/10/2026) is 72px, every date is one 16px line at 1440, 900 and 375 px; at 1440 and 900 cells share the left edge of the Date header, at 375 they share its right edge; no horizontal overflow. Overview rows read asked today, proposed today, proposed yesterday, oldest 23/10/2026 on one line each, hover in the project's format with (UTC). Board cards show one date matching the Tasks list's last column (same text and hover per task); the due date still reads Due: 06/12/2026.

Review change: WaitingCells now takes dateLabel (asked, proposed, oldest) and the stored date, and renders StoredDate compact with the project's dateFormat itself. Its date prop used to be a free ReactNode, which is how two of the three rows came to print a raw stored date; now every kind of Waiting row shows its date the same way.

Checks: check:types and check . pass. Focused: the 3 changed test files pass (15 tests); every test file importing the changed components passes (51 tests in 7 files, plus 77 App-level web tests). Full bun run test: 3769 pass, 13 skip, 25 fail. 24 are the known failures on this machine (3 update-nix, 10 cli-decision-archive, 8 cli-create-preserves-existing-files, 3 server tests timing out at 12 s). The 25th, ContentStore > lists new hidden Markdown files with their exact paths in live updates, timed out in a 5 s watcher wait while another full suite was running on the machine; content-store.test.ts passes alone (70 of 70) and does not touch the changed files.

Review round: the card and the List row now share TaskLastChange (src/web/components/TaskLastChange.tsx), so the keep-in-step comment in TaskCard is gone; each caller keeps its own wrapper and the DOM is unchanged. check:types and check . pass; 243 tests in the 19 test files that render cards, List rows, the Overview or the decision log pass. In the browser, the List and the Board show the same date and hover per task, with the sr-only label and the date inside each caller's wrapper as before.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Lists now show every date in one compact form: today, yesterday, days up to a week, then the date without a time, with the stored UTC value on hover.

- Decision log rows use the compact date. The 96px Date column needs no change: the widest value (dd/mm/yyyy) is 72px and stays on one line at 1440, 900 and 375px.
- Waiting for you rows on the Overview get their date from WaitingCells, which shows a label (asked, proposed, oldest) and the compact date in the project's dateFormat. Its date prop used to take any markup, which let two rows print the raw stored date.
- Board cards show one date, the task's last change, through TaskLastChange, a new component that the Tasks list row now uses too. The due date is unchanged.

Verification: tests in web-decision-log, web-workspace-overview and web-task-card-dates use dates derived from the run clock; all seven new or changed assertions failed on the old components. check:types and check . pass, and the 243 tests in the files that render these views pass. The full suite showed only the 24 known failures on this machine, plus one ContentStore watcher timeout under load that passes alone. I also compared all three views in the browser.

Limitation: a stored date without a time, such as an old decision dated 2025-06-22, gets no hover, as in the Tasks list. That behaviour lives in date-display.ts, which was out of scope.
<!-- SECTION:FINAL_SUMMARY:END -->
