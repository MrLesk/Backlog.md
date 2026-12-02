---
id: BACK-864
title: Rebuild the Drafts page on the redesigned page patterns
status: Done
assignee:
  - '@claude'
created_date: '2026-12-01T21:42:56Z'
updated_date: '2026-12-02T00:54:34Z'
labels:
  - web
dependencies:
  - BACK-862
references:
  - src/web/components/DraftsList.tsx
  - src/web/components/TaskList.tsx
  - src/web/components/RecordPage.tsx
  - src/web/App.tsx
  - src/web/components/TaskDetails.tsx
modified_files:
  - src/web/components/TaskPageLayout.tsx
  - src/web/components/TaskToolbar.tsx
  - src/web/components/DraftsList.tsx
  - src/web/App.tsx
  - src/web/components/TaskDetails.tsx
  - src/test/web-draft-editing.test.tsx
  - src/test/web-task-details-final-summary.test.tsx
  - src/test/web-app-open-detail-refresh.test.tsx
  - src/web/components/PageHeader.tsx
  - src/web/components/TaskList.tsx
type: enhancement
ordinal: 457000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The Drafts page kept the layout it had before the redesign and only took the new colors: a large "Draft Tasks" title, one tall card per draft with the full created date and time, and a large "Promote to Task" button on every card. Drafts are tasks that are not on the board yet, and the Tasks list already has a row for a task. The page should read as that list does.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The page header matches the redesigned list pages: the title Drafts with the number of drafts and a compact primary button that adds a draft, on the shared page gutters
- [x] #2 Each draft is a row in the look of a Tasks list row, with the draft mark, ID, title, labels and the compact date
- [x] #3 A row opens the draft as a card does today, including opening it in a new tab
- [x] #4 Promoting a draft to a task is available on its row without opening the draft and behaves as it does today
- [x] #5 With no drafts the page says so in one line and still offers the button that adds a draft
- [x] #6 Labels use sentence case on the page and in the dialog that creates a task or a draft
- [x] #7 At 390 px nothing scrolls sideways and no control is cut off
- [x] #8 The page reads correctly in light and dark with the shared tokens only
- [x] #9 The existing Drafts tests pass, changed only where they named the old markup
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Page (src/web/components/DraftsList.tsx, rewritten in the style of the redesigned components: tabs, double quotes). PageHeader with the title Drafts, the number of drafts in mono once they have loaded, and a toolbar with New draft at its right end, where New task, New doc and New decision sit: PRIMARY_BUTTON with the plus icon, calling onNewDraft as today. Below the header, on panel-gutter, one of: the error with Retry (role alert), "Loading drafts…" until the first read lands (role status), "No drafts" in one line, or the list. The page-shell wrapper, the "1 draft" text, the empty-state icon and its helper sentence go.

2. Rows (DraftRow, local to DraftsList.tsx, as DocumentRow is local to DocumentationIndex.tsx). Each draft is a row in the grid of a top-level Tasks list row, built from the same shared parts: PriorityBars; the ID in mono, as wide as the longest ID so the IDs line up; StatusMark of the draft's status as the draft mark (Draft is not a workflow status, so StatusMark draws the dashed ring that the draft's own page shows, the look the Overview's Waiting for you row uses for drafts); the title as a TaskLink named by taskLinkLabel; then the details: TaskTags (type, project, labels), the first assignee and +N, the compact StoredDate (updated, else created, "Updated" for screen readers) and Promote to task. From 64rem of list width a row is one line; below that the details wrap onto a second line under the ID, and Promote to task ends that line. Hairline separators, hover bg-hover, panel-gutter, and a relative @container list, as in TaskList. TaskList.tsx does not change: its TaskRow carries status groups, subtask nesting and rails, the parent link and the question line, none of which a draft has, and it has no place for a row action.

3. Opening a draft. A plain click on the title opens the draft over the Drafts page (/drafts?task=ID); Ctrl or Cmd-click and middle-click open its own page in a new tab (TaskLink). A plain click elsewhere on the row opens it too (isTaskOpeningClick and useOpenTask, as on a Tasks row).

4. Promoting. Promote to task (SECONDARY_BUTTON) sends the request it sends today (apiClient.promoteDraft) and then reloads the list, so the draft leaves it; there is no confirmation, as today. The button stops its click so the row does not open the draft (as SubtaskMarker does). While a promotion runs, every Promote to task button is disabled, so a second click sends no request. A failed load or promotion shows its message with Retry, which reloads the list as today, below the header instead of in place of the whole page.

5. Loading and live updates. drafts is null until the first read lands, which replaces the loading flag. A reload (the drafts-updated event App sends after every data refresh, and the reload after a promotion) keeps the rows on screen and swaps them when the read lands, instead of blinking to the loading line. The client sort goes: its comparator is NaN for DRAFT- IDs, so it never reordered anything and the page shows the server's order, by ID. Order of the rows: see Q1.

6. App.tsx: the drafts route also passes statuses (for the mark), the configured priorities (for the bars) and the configured projects (for the project chip), as the Tasks page gets them.

7. TaskDetails.tsx, the dialog title only: "Create new task" and "Create new draft".

8. Tests, src/test/web-draft-editing.test.tsx (Web drafts list). The opening test clicks the title link instead of the old h3 heading, and its render passes statuses; it also checks that the link's address is the draft's own page (what a new tab opens) and that a click elsewhere on the row opens the draft. New: Promote to task on a row sends one request even when clicked twice while it runs, keeps the address at /drafts and removes the row after the reload. New: with no drafts the page says No drafts and New draft calls onNewDraft.

9. Checks: bun run check:types, bun run check ., the focused tests, then bun run test. Build, serve a scratch project, and look at the page with drafts, without drafts and with a failed request, at desktop width and 390 px, light and dark. codehygiene on the changed files.

Decisions asked before implementation:
Q1. Order. backlog draft list and the terminal's drafts list order drafts by priority, then ID; the page shows them by ID. Recommended: sortTasks(drafts, "priority", priorities), as backlog draft list does, with a test. Otherwise the server's order by ID stays.
Q2. The create dialog's Priority choices start with "No Priority" (TaskDetails.tsx), which AC #6 covers but the brief keeps out of scope. Recommended: "No priority", the spelling PriorityBars uses.
Q3. New draft as PRIMARY_BUTTON is 26 px with 12 px text; New task is 32 px and New doc and New decision are 30 px. Recommended as written, since PRIMARY_BUTTON is the shared compact primary button; the alternative is the look of the record pages' New.
Q4. BACK-863 also needs flat rows in the Tasks look. This plan needs no shared row; if one is wanted for both pages, decide it before either page builds its row.

Revised after review, replacing the matching parts above:
- New draft and New task are one NewButton component (label, onClick, ref) in PageHeader.tsx.
- Promote to task is a quiet text button, one title line tall, named after its draft for screen readers.
- A failed promotion keeps the rows and shows its message above them; Retry belongs to a failed read only.
- After a promotion, keyboard focus moves to the next row's Promote to task, the previous row's when the promoted row was the last, or New draft when no draft is left.
- loadDrafts applies only its newest read.
- The draft row uses ROW_LAYOUTS and ROW_PADDING from TaskList.tsx, and TaskLastChange for its date.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Built as planned, with the answers to Q1 to Q4:
- Q1. The rows follow `backlog draft list`: sortTasks(drafts, "priority", priorities), so priority, then ID. Test added.
- Q2. The priority choice without a value reads "No priority" (TaskDetails.tsx). Two tests that found the priority select by its old option text now find it by its name, Task priority (web-task-details-final-summary, web-app-open-detail-refresh).
- Q3. The look of New task moved out of TaskToolbar into NEW_BUTTON and NewButtonIcon, next to PRIMARY_BUTTON in TaskPageLayout.tsx. New task and New draft use both; the plus is part of that look, so it is defined there too.
- Q4. No shared row. DraftRow and DraftRowDetails (split as TaskRow and TaskRowDetails are) use only PriorityBars, StatusMark, TaskLink with taskLinkLabel, TaskTags, StoredDate, isTaskOpeningClick and useOpenTask.

Promote guard: as Accept and Reject on the decision page, every Promote to task is aria-disabled while a promotion runs, and a ref turns away a second click before any render. With disabled, React skips the button's handler, but a click still reached the row in the test and opened the draft.

A draft without tags hides the empty tags cell, so its details start under the ID. TaskList's rows keep that empty cell, which indents the details of a task without tags by 12 px at narrow widths; left as it is.

The comment in web-draft-editing.test.tsx that said the Drafts page reports the new ID is corrected: promotion answers { success: true } and no screen shows the new ID.

Observed, not changed: the dialog that creates a draft shows Draft with the empty ring of a first status, because App gives that dialog ['Draft', ...statuses]; the Drafts rows and the draft's own page show the dashed ring.

Checks: bun run check:types and bun run check . pass. Focused web tests: 99 pass. bun run test: 3780 pass, 13 skip, 24 fail, the known list (3 update-nix for the Node version, 18 in cli-decision-archive and cli-create-preserves-existing-files after offline-mode leaks DEBUG, 3 server tests timing out under load). CI-style run (run-ci-tests --profile=full --parallel=4 --isolate): DOM pass 529 pass; parallel pass 3264 pass, 4 fail, all 5 s timeouts in commit-failure-after-change and cli-pipe-output, whose 24 tests pass when run alone. codehygiene flagged deep nesting in the row's details, resolved by DraftRowDetails; no findings on the other changed lines.

Rendered in a built binary with headless Chrome at 1440 px and 390 px, light and dark: drafts, no drafts, loading, a failed read, the create dialog, the Tasks header, a draft opened by a row click, and a promotion. At 390 px nothing is wider than the window and no control is cut off.

Review round:
- The row's date is TaskLastChange, as on Tasks rows and Board cards.
- Promote to task is quiet: no frame, ink-2 text, a bg-line hover fill that differs from the row's bg-hover in both themes, 20 px tall. Draft rows measure 37 px, as Tasks rows do. Screen readers hear "Promote to task DRAFT-n": the visible label, then the ID in an sr-only span.
- A failed promotion keeps the rows and shows its message as an alert above them. A failed read still replaces the rows with its message and Retry.
- After a promotion, keyboard focus moves to the next row's Promote to task, to the previous row's when the promoted row was the last, or to New draft when no draft is left, as the decision page moves focus when Accept and Reject go away.
- loadDrafts numbers its reads and applies only the newest, as App does with loadAllDataRequestRef, so an older read landing late cannot bring back a promoted draft.
- NewButton (label, onClick, ref) in PageHeader.tsx replaces NEW_BUTTON and NewButtonIcon, used by the Tasks toolbar and the Drafts header. The small-button comment in TaskPageLayout.tsx no longer lists the pages that use them.
- TaskList.tsx exports ROW_LAYOUTS and ROW_PADDING, and its comments say the Drafts rows use them; the draft row takes its grid, details placement and padding from them.
- Tests: the first Drafts test absorbed the row test; the order test reads the ID cells; the promote test also checks the button's name and where focus goes. New: a failed promotion keeps the rows, shows an alert and offers no Retry; an older read landing after a newer one changes nothing. Removing the read guard or the focus move makes the matching test fail.
- Checks: check:types and check . pass; all 48 web test files pass (485 tests); codehygiene reports nothing on the changed lines. In headless Chrome at 1440 and 390 px, light and dark: no sideways overflow and no cut control; a keyboard promotion moved focus DRAFT-2 to DRAFT-4, the last row to the one before it, and the only draft to New draft.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
The Drafts page now reads as the Tasks list.
- The header shows Drafts, the count and New draft, a NewButton that New task shares.
- Each draft is a row in the Tasks row grid (ROW_LAYOUTS and ROW_PADDING from TaskList). It shows priority bars, the ID, the dashed ring of the Draft status, the title link, tags, the first assignee, the last change (TaskLastChange), and a quiet Promote to task that screen readers name after its draft.
- Rows follow `backlog draft list` (priority, then ID). A row opens its draft in the panel; the title opens the draft's own page in a new tab.
- Promotion sends the same request as before, one at a time. When it fails, the rows stay and an alert shows the reason. Afterwards keyboard focus moves to the next row's Promote to task, or to New draft when no draft is left.
- The page applies only its newest read, so a late read cannot bring a promoted draft back.
- Empty, loading and failed-read states keep the header and New draft.
- The create dialog's title and its No priority choice are in sentence case.

Verified:
- bun run check:types and bun run check . pass.
- The 48 web test files pass (485 tests), including new tests for promotion, a failed promotion, out-of-order reads, the empty page and the order.
- Headless Chrome at 1440 and 390 px, light and dark: no sideways overflow and no cut control; rows are 37 px, as on Tasks; focus moves as described after keyboard promotions; the dialogs show their sentence-case titles and No priority.
- Before the review round, bun run test failed only the 24 tests known to fail on the base.

The reviewer asked for the first Drafts test to absorb the row test. Two tests elsewhere now find the priority select by its name, because its first choice is now spelled No priority.

Follow-ups, not in scope:
- A toast naming the new task ID (the promote API returns no task).
- The create dialog shows Draft with the empty ring of a first status.
- Error styles differ across list pages.
- TaskList's empty tags cell indents tag-less rows by 12 px at narrow widths.
<!-- SECTION:FINAL_SUMMARY:END -->
