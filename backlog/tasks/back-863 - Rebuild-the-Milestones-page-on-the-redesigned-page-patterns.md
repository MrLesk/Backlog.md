---
id: BACK-863
title: Rebuild the Milestones page on the redesigned page patterns
status: Done
assignee:
  - '@claude'
created_date: '2026-12-01T21:42:52Z'
updated_date: '2026-12-02T00:53:27Z'
labels:
  - web
dependencies:
  - BACK-862
references:
  - src/web/components/MilestonesPage.tsx
  - src/web/components/MilestoneTaskRow.tsx
  - src/web/components/TaskList.tsx
  - src/web/components/RecordPage.tsx
  - src/web/components/ActionsMenu.tsx
modified_files:
  - src/web/components/RecordPage.tsx
  - src/web/components/TaskToolbar.tsx
  - src/web/components/MilestoneProgress.tsx
  - src/web/components/Board.tsx
  - src/web/components/MilestoneTaskRow.tsx
  - src/web/components/MilestonesPage.tsx
  - src/web/App.tsx
  - src/test/web-milestones-page-search.test.tsx
  - src/test/web-milestones-page-unassigned-filter.test.tsx
  - src/test/web-task-detail-deeplink.test.tsx
  - src/web/components/TaskList.tsx
  - src/web/components/TaskPageLayout.tsx
  - src/web/lib/lanes.ts
  - src/test/web-board-batch-move.test.tsx
  - src/web/components/MilestoneDialog.tsx
type: enhancement
ordinal: 456000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The Milestones page kept the layout it had before the redesign and only took the new colors. Next to the Tasks page it looks like another product: a larger and heavier title, oversized buttons, status and priority as text pills where the rest of the app uses the status mark and the priority bars, always visible red Remove and amber Archive buttons on every milestone, a field labelled "Search tasks" that filters this page, Title Case labels, and narrower page gutters. At phone width the row of milestone actions runs off its card.

The page keeps everything it does. It gets the patterns that the redesigned Tasks, Docs and Decisions pages share.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The page header matches the redesigned list pages: the title with the number of milestones, the field that filters the tasks on this page, and a compact primary button that adds a milestone, on the shared page gutters
- [x] #2 Each milestone, and the tasks without a milestone, is a group in the look of the Tasks list groups: a header with the name, the number of tasks and the progress, and task rows with the status mark, ID, title and priority bars
- [x] #3 A task row opens the task the way a Tasks list row does, including opening it in a new tab
- [x] #4 Edit, Archive and Remove of a milestone are in a More actions menu like the one on the task page, Remove asks for confirmation as it does today, and the links to the Board and the List of the milestone stay one click away
- [x] #5 Every action the page offers today is still available and behaves the same, including dragging a task to another milestone; the plan lists them
- [x] #6 Labels use sentence case and no text repeats a heading
- [x] #7 At 390 px nothing scrolls sideways and no control is cut off
- [x] #8 The page reads correctly in light and dark with the shared tokens only
- [x] #9 The existing Milestones tests pass, changed only where they named the old markup
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
**Findings**
- Before: under the page header, a field with the placeholder "Search tasks" and the accessible name "Search milestones" that narrows the tasks with the shared task search, and "+ Add milestone". Then a card of the tasks without a milestone (active tasks only, 12 then "Show all"/"Show less", a drag hint), one card per milestone, and the completed milestones behind a toggle. Rows were whole-row links with a drag handle that drag onto a milestone card.
- Exports are read-only: no add, edit, archive, remove or drag. An export with milestones but no tasks shows only names and due dates.
- The Tasks page shows one milestone through its Milestone filter (`/tasks?milestone=<id>`) and, on the board, through Milestone lanes. The Board link is `/board?lane=milestone&milestone=<id>` (one lane, so no lane header; the board remembers that lanes are on); the List link `/tasks?milestone=<id>`. Both keep these addresses.
- RecordIndexHeader, the header of Docs and Decisions, fits this page once its filter tabs are optional and New can open a dialog.

**Structure**
- MilestonesPage.tsx keeps the page state (search, open groups, the dragged task, messages, dialogs) and the data (core milestone buckets, shared task search, ordering). It renders the header; one scroll area in the shared gutters with a status line while a milestone is archived, one dismissible alert line for a failed archive or move, the group of tasks without a milestone, the active milestones (with tasks first, then empty, each by ID) and a "Completed milestones" group bar holding the completed ones; "No milestones yet" when there is nothing; and the remove dialog.
- GroupBar (in MilestonesPage.tsx): the bar of a group in the look of a Tasks list status group: toggle with chevron, name and count. A milestone's bar adds its summary (progress, a status mark with a count per status, "Due <date>") and, after a hairline, List, Board and More actions; below md the summary takes a second line that starts under the name.
- MilestoneGroup (in MilestonesPage.tsx): the bar and, while open, the rows. It keeps its own drag-over state, as TaskColumn does, and shows the Board's drop look (a teal dashed outline inside the group, drawn over the bar, so a closed group shows it too). The task's own milestone is no drop target.
- MilestoneTaskRow.tsx: one row with the cells of a Tasks list row (priority, ID, status, title link with TASK_ROW_TITLE_LINK, open-questions mark, the branch of a task from another branch); MilestoneRowNote, the line under the rows in the same columns.
- MilestoneDialog.tsx: one dialog for New milestone and Edit milestone (same fields; title and button by mode), which owns its fields, error and busy state and focuses the name field through Modal's initialFocusRef.
- Reused: PageHeader, RecordIndexHeader, ActionsMenu, Modal, SuccessToast, StatusMark, PriorityBars, OpenQuestionsMark, TaskBranch, TaskLink with isTaskOpeningClick and useOpenTask, taskLinkLabel, StoredDate, MilestoneProgress (shared with the Board's lane header), TaskLayoutIcon, QUIET_CONTROL, SECONDARY_BUTTON, PRIMARY_BUTTON, NO_MILESTONE_FILTER_LABEL.

**Where each action and piece of information goes**
Header
- Title and project line: PageHeader; beside the title, the number of milestones the page lists.
- Search: the RecordIndexHeader field, "Search tasks" as placeholder and accessible name, same filtering. While searching, only the groups with matches are listed, open; with no match anywhere, one line 'No tasks match "<query>"' with Clear search. Clearing: Clear search, or the clear button browsers draw in a search field.
- New milestone: compact primary button, opens the milestone dialog, write access only.
- Success messages: SuccessToast for 3 s. A failed archive or move: an alert line under the header until the next action succeeds or the person dismisses it. Dialog errors stay in their dialog.
Tasks without a milestone
- "No milestone" group (name and count of active tasks, open by default, no progress); active tasks only, newest first; 12, then "Show all N tasks"/"Show less"; "No active tasks. Completed tasks are hidden." when only done tasks are left.
Milestones
- Bar: name, count, progress, counts per status, due date, List and Board (same addresses), More actions with Edit, Archive (same native confirmation) and Remove (same dialog, red confirm button). Open by default with at most 8 tasks.
- Rows: done tasks last, then newest first; 10, then "View all N tasks" to the List. An empty milestone shows "No tasks", "Drop here" during a drag.
- Drop target: the whole group, except the task's own milestone; a failed move shows in the alert line.
- Completed milestones: a closed group bar; open, it lists the completed milestones.
Rows
- PriorityBars, ID in mono as wide as the longest listed ID, StatusMark, title link, open-questions mark, branch chip. A plain click opens the task over the page; Ctrl, Cmd or middle click on the title opens a new tab. The whole row drags with the grab cursor; rows of tasks that cannot change here (another branch, archived) do not drag.
Empty page: "No milestones yet".
Dialogs: New and Edit share MilestoneDialog (focus in the name field, back to the control that opened it on close); Save without a change closes without a request. The remove dialog names the milestone and has a red confirm button.
Read-only and partial browsers: no New milestone, menu or dragging; without tasks, a header without search and only names and due dates.

**Shared changes**
- RecordPage.tsx: RecordIndexHeader `filter` optional; `create` is a link or a button that opens a dialog.
- TaskToolbar.tsx: TaskLayoutIcon. TaskList.tsx: TASK_ROW_TITLE_LINK. TaskPageLayout.tsx: QUIET_CONTROL (Expand uses it).
- MilestoneProgress.tsx: the bar and percentage of the Board's lane header, now shared. Board.tsx and lanes.ts: the lane of tasks without a milestone is "No milestone" (NO_MILESTONE_FILTER_LABEL).
- App.tsx passes the configured priorities to the page.

**Tests and checks**
- web-milestones-page-search.test.tsx: header, ordering and due date, search (only groups with matches, opened; one no-match line; clearing), edit, remove, archive, drag (and no drop on the own milestone), failed move alert, read-only rows, a row drawn and opened like a Tasks list row, dialog focus. web-milestones-page-unassigned-filter.test.tsx, web-task-detail-deeplink.test.tsx and web-board-batch-move.test.tsx follow the new markup and labels.
- bun run check:types, bun run check ., focused and web tests, the full suite compared with the known failures; screenshots in headless Chrome at 1440, 680 and 390 px, light and dark, writable and read-only.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Implemented as planned, with the review answers:
- The group of tasks without a milestone is "No milestone" (the words of the task page's Milestone property and the Milestone filter) and shows its name and count only. In the remove dialog, "Leave tasks unassigned" became "Leave tasks without a milestone", and its success message says the same, so "unassigned" no longer means "without a milestone" anywhere on the page.
- Milestone headers show the due date, a status mark with its count for each configured status that has tasks, and MilestoneProgress, which the Board's milestone lane header now uses too (same markup, so the Board looks the same).
- Rows show the open-questions mark after the title (BACK-857), as Tasks list rows do.
- TaskToolbar exports TaskLayoutIcon, so a milestone's List and Board links draw the icons of the Tasks page's layout switch.
- No shared row: MilestoneTaskRow is built from PriorityBars, StatusMark, OpenQuestionsMark, TaskLink (isTaskOpeningClick, useOpenTask), taskLinkLabel and TaskBranch. MilestoneRowNote draws the line under the rows ("No tasks", "Show all N tasks", "View all N tasks") in the rows' columns, so it starts where the titles start.

Rows that do not drag: a row drags only when the page can write and isReadOnlyTask(task) is false, so tasks from another branch and archived tasks keep their milestone here, as Board cards from another branch do. Such a row has no grip; its grip cell stays empty so the columns line up. How a reader can tell why:
- A task from another branch shows its branch after the title with TaskBranch, the chip Board cards and Tasks list rows show, with the tooltip "Read-only task from the <branch> branch". The Board also gives such a card a dashed border and a not-allowed cursor; rows have no border to dash, and a not-allowed cursor would be wrong on a row that still opens the task on a click, so those two are not copied.
- An archived task: the Board has no way, because it never lists archived tasks. Its row has no grip, and opening it shows the task page's note "This task is archived, so it cannot be changed." Nothing on the row itself says archived.

Other changes:
- App passes the configured priorities to the page, so the priority bars match the Tasks list when a project configures its own priorities.
- RecordIndexHeader (RecordPage.tsx): `filter` is optional, and `create` is a link (`{ label, to }`) or a button that opens a dialog (`{ label, onClick }`), with the same look. Docs and Decisions are unchanged.
- Success messages use SuccessToast with one 3 s timer. While a milestone is archived a status line names it and its More actions button is disabled; a failed archive is an alert line under the header. The three dialogs share one error line.
- Save in the edit dialog without a change closes it without a request.
- Removed: the card and table markup, the status pill colors, safeIdSegment, the inline opacity set on drag, the custom clear button, the drag hint, the page-shell wrapper on this page.

Tests: web-milestones-page-search.test.tsx finds the field by "Search tasks" and reaches Edit, Archive and Remove through More actions; it clears the search by emptying the field and through Clear search on the no-match line; its texts follow the new copy. New cases: the header count, archive after confirmation (nothing on cancel), a drag onto another milestone (and nothing for a drop on its own milestone), read-only rows not dragging with the branch named, and a row drawn and opened like a Tasks list row (marks, title link address, plain click, Ctrl click). web-milestones-page-unassigned-filter.test.tsx reads the count from the group header and the new empty text. web-task-detail-deeplink.test.tsx uses "Search tasks", "Show all 14 tasks" and "Show less".

codehygiene: flattened the drop handlers out of a nested ternary, split the state declarations into stanzas, replaced &quot; entities with template strings, and named the row's title cell as TaskList does. Left as is: the parallel state and JSX depth of the three dialogs, which only splitting them into their own components would resolve (possible follow-up).

Review round:
- Drop target: MilestoneGroup keeps its own drag-over state (as TaskColumn keeps isDragOver) and draws the Board's drop look, a teal dashed outline inside the group, over its bar, so a closed group shows it too. The task's own milestone gets no onDrop, so it is no target, as a Board column is none for its own cards. The page keeps only the dragged task.
- Dialog focus: New milestone and Edit are one MilestoneDialog that focuses the name field through Modal's initialFocusRef (autoFocus ran before Modal noted the opener). Focus returns to New milestone or More actions on close. The dialog owns its fields, error and busy state; the shared dialog error and the duplicated field states are gone, and the remove dialog has its own error.
- A failed move or archive is one alert line under the header ("Could not move TASK-1 to Launch: <reason>"), cleared by the next successful action or Dismiss.
- Search lists only the groups with matches, open (a search keeps its own record of open groups, cleared with the search); with no match anywhere, one no-match line with Clear search. "No tasks" now means the milestone has none.
- Milestone bar: progress first, then the counts per status and "Due <date>" (no colon, as Tasks rows write it), a hairline, then List, Board and More actions; the summary is on its own line below md, starting under the name.
- No grip: rows drag like Tasks list rows and Board cards, without a handle, with the grab cursor. A row that does not drag (a task from another branch, or an archived one) keeps the pointer cursor; a branch task shows its branch with TaskBranch, as Board cards do. An archived task's row shows nothing more; the Board never lists archived tasks, and the task page says "This task is archived, so it cannot be changed."
- Completed milestones is a normal group bar, closed by default.
- Remove: ActionsMenu has no destructive item, so only the remove dialog's confirm button has the blocked color.
- Shared values: NO_MILESTONE_FILTER_LABEL names the group, and the Board's lane too (lanes.ts uses it; Board.tsx shows each lane's label); TASK_ROW_TITLE_LINK from TaskList.tsx; QUIET_CONTROL from TaskPageLayout.tsx (Expand uses it). The note under the rows draws its ID spacer in the mono face, so its text starts where the titles start. One milestone lookup (milestoneOf); the summary is passed only when there is something to show.
- Checks: types, Biome, the 514 web tests, the reviewer's focus probe. Screenshots at 1440, 680 and 390 px in light and dark, including a drag over a closed milestone, a search with matches in one group, both dialogs, the completed bar and dark read-only exports.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Rebuilt the Milestones page on the patterns of the redesigned Tasks, Docs and Decisions pages, keeping what it does.

- Header: RecordIndexHeader with the title and the number of milestones, "Search tasks" and a compact New milestone button.
- Groups: each milestone, and the tasks without one ("No milestone"), is a group in the Tasks list look. A milestone's bar shows its progress, a status mark with a count per status and its due date, then List and Board (the Tasks page's milestone filter and lanes, same addresses) and More actions with Edit, Archive (native confirmation) and Remove (dialog, red confirm). Completed milestones sit in a closed group bar.
- Rows: priority bars, ID, status mark, title link, open-questions mark and the branch of a task from another branch. A row opens its task as a Tasks list row does, including a new tab from the title link, and drags onto another milestone, which shows the Board's teal dashed drop outline even when closed. Tasks that cannot change here do not drag; a failed move or archive shows under the header until dismissed or the next success.
- Search lists only the groups with matches, open, or one no-match line with Clear search. New and Edit share one dialog that focuses the name field and returns focus to the control that opened it; saving without a change sends nothing.
- Shared: MilestoneProgress (with the Board's lane header), TaskLayoutIcon, TASK_ROW_TITLE_LINK, QUIET_CONTROL, RecordIndexHeader's dialog button, and "No milestone" for the Board's lane as well.

Verified: types, Biome, the Milestones, deeplink and Board tests, all 514 web tests, and the reviewer's focus probe. The full suite showed only the known 24 failures, and those files pass alone. Headless Chrome screenshots at 1440, 680 and 390 px in light and dark, writable and as read-only exports, show no sideways scrolling.

Follow-ups, not done: App passes archived and other-branch tasks to the page; a group for a milestone without a file sends its raw name to Edit, Archive and Remove; ActionsMenu has no destructive item style; the remove dialog could become its own component like MilestoneDialog.
<!-- SECTION:FINAL_SUMMARY:END -->
