---
id: BACK-863
title: Rebuild the Milestones page on the redesigned page patterns
status: In Progress
assignee:
  - '@claude'
created_date: '2026-12-01T21:42:52Z'
updated_date: '2026-12-01T23:51:26Z'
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
- [ ] #1 The page header matches the redesigned list pages: the title with the number of milestones, the field that filters the tasks on this page, and a compact primary button that adds a milestone, on the shared page gutters
- [ ] #2 Each milestone, and the tasks without a milestone, is a group in the look of the Tasks list groups: a header with the name, the number of tasks and the progress, and task rows with the status mark, ID, title and priority bars
- [ ] #3 A task row opens the task the way a Tasks list row does, including opening it in a new tab
- [ ] #4 Edit, Archive and Remove of a milestone are in a More actions menu like the one on the task page, Remove asks for confirmation as it does today, and the links to the Board and the List of the milestone stay one click away
- [ ] #5 Every action the page offers today is still available and behaves the same, including dragging a task to another milestone; the plan lists them
- [ ] #6 Labels use sentence case and no text repeats a heading
- [ ] #7 At 390 px nothing scrolls sideways and no control is cut off
- [ ] #8 The page reads correctly in light and dark with the shared tokens only
- [ ] #9 The existing Milestones tests pass, changed only where they named the old markup
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 bun run check:types passes when TypeScript touched
- [ ] #2 bun run check . passes when formatting/linting touched
- [ ] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
**Findings**
- Today, under the page header: a field with the placeholder "Search tasks" and the accessible name "Search milestones" that narrows the tasks with the shared task search, and "+ Add milestone". Then a card of the tasks without a milestone (active tasks only, 12 then "Show all"/"Show less", a drag hint), one card per milestone, and the completed milestones behind a toggle (always listed while searching). Rows are whole-row links that drag onto a milestone card.
- Exports are read-only: no add, edit, archive, remove or drag. An export with milestones but no tasks shows only names and due dates: no search, counts, progress, links or rows.
- The Tasks page shows one milestone through its Milestone filter (`/tasks?milestone=<id>`) and, on the board, through Milestone lanes (`lane=milestone`). The Board link is `/board?lane=milestone&milestone=<id>`: the board filtered to the milestone with lanes on (one lane, so no lane header; the board remembers that lanes are on). The List link is `/tasks?milestone=<id>`. Both keep these addresses; a test pins them.
- RecordIndexHeader, the header of Docs and Decisions (title, count, search field, compact New), fits this page once its filter tabs are optional and New can open a dialog.

**Structure**
- MilestonesPage.tsx keeps the state, the data (core milestone buckets, shared task search, ordering), the three dialogs and the messages. It renders the header and one scroll area under it in the shared gutters: a status line while a milestone is archived and an alert line when archiving fails, the no-match line, the group of tasks without a milestone, the active milestones (with tasks first, then empty, each by ID), the Completed milestones caption and its milestones, or "No milestones yet".
- MilestoneGroup (in MilestonesPage.tsx): one group in the Tasks list look. Header: an h3 toggle (chevron, name, count in mono); for a milestone then its due date, its status marks with counts, its progress bar and percentage, the List and Board links and More actions. Below sm the due date, counts and progress take a second header line. Body: the rows, then "View all N tasks" (milestones, after 10) or "Show all N tasks"/"Show less" (no milestone, after 12), or the empty row.
- MilestoneTaskRow.tsx: one task row with the cells of a Tasks list row.
- Reused: PageHeader, RecordIndexHeader, ActionsMenu, Modal, SuccessToast, StatusMark, PriorityBars, OpenQuestionsMark, TaskLink with isTaskOpeningClick and useOpenTask, taskLinkLabel, StoredDate, PRIMARY_BUTTON and SECONDARY_BUTTON, section-caption, panel-gutter.

**Where each action and piece of information goes**
Header
- Title and project line: PageHeader as now; new beside the title, the number of milestones the page lists.
- Search: the RecordIndexHeader field, "Search tasks" as placeholder and accessible name, same filtering. Clearing: the clear button browsers draw in a search field, and Clear search on the no-match line; the custom clear button goes.
- + Add milestone: compact primary "New milestone", same dialog, write access only.
- Success messages (added, updated, renamed, removed, archived): SuccessToast for 3 s.
- Errors: a failed archive is an alert line under the header; add, edit and remove errors stay in their dialogs.
- No-match notice: 'No tasks match "<query>"' and a quiet Clear search button, in neutral colors.
Tasks without a milestone
- Heading, count of active tasks, Collapse/Expand (open by default): the group header and its toggle.
- Rows: active tasks only, newest first; 12, then "Show all N tasks"/"Show less".
- Empty: "No active tasks. Completed tasks are hidden."; while searching "No matching tasks". The group stays hidden when there are no such tasks and no search.
- Drag hint sentence: removed; the grip on each row stays.
- Column captions (ID, Title, Status, Priority): removed; the marks carry their names.
Milestones
- Name, due date (configured format), task count, percentage and bar, counts per status: the group header.
- Board and List: header links with the Tasks page's layout icons, same addresses, one click.
- Edit, Archive, Remove: a More actions menu (ActionsMenu, as on the task page), in that order. Archive asks the same native confirmation; Remove opens the same dialog. The menu button is disabled while that milestone is archived.
- Hide/Show tasks: the header toggle; open by default with at most 8 tasks.
- Rows: done tasks last, then newest first; 10, then "View all N tasks" to the List.
- Empty milestone: a "No tasks" row that reads "Drop here" while a task is dragged.
- Drop target: the whole group; the group under the pointer gets the drop look of a Board column; a drop on the task's own milestone sends nothing.
- Order: with tasks, then empty, by ID; completed ones under "Completed milestones" with its count, closed until opened, always open while searching.
Rows
- Grip (write access), PriorityBars, ID in mono as wide as the longest listed ID, StatusMark, the title as a TaskLink, OpenQuestionsMark.
- Opening: a plain click anywhere on the row opens the task over the page; Ctrl, Cmd or middle click on the title opens a new tab; Tab reaches the title link.
- Drag: the whole row (title link draggable={false}, as on Board cards); it dims while dragged.
- Done tasks are no longer struck through; the status mark says done.
Empty page: "No milestones yet".
Dialogs: same fields, checks and requests. Title "New milestone"; the add dialog's name label linked to its field; SECONDARY_BUTTON and PRIMARY_BUTTON; "Saving…" and "Removing…" stay on their buttons; the remove sentence names the milestone without repeating the title; Save without a change closes the edit dialog without a request.
Read-only and partial browsers: as today (no New milestone, menu or grip; without tasks, a header without search and only names and due dates).

**Files**
- src/web/components/MilestonesPage.tsx and src/web/components/MilestoneTaskRow.tsx.
- Shared, small: src/web/components/RecordPage.tsx, RecordIndexHeader: `filter` optional; `create` is `{ label, to }` (a link, as now) or `{ label, onClick }` (a button that opens a dialog), same look.
- Pending approval: a small MilestoneProgress shared by the Board's lane header and the milestone group header (otherwise its markup is copied); TaskToolbar.tsx exporting the layout icon (otherwise two icon paths are copied).
- Removed: the card and table markup, the status pill colors, safeIdSegment, the inline drag opacity, the page-shell wrapper on this page (the class stays while Drafts and Settings use it).

**Tests**
- web-milestones-page-search.test.tsx: find the field by "Search tasks"; reach Edit, Archive and Remove through More actions; clear by emptying the field; new no-match and empty texts; the header test also checks the count, the archive test confirms and archives. New: dragging a row to another milestone moves the task and refreshes, a drop on its own milestone sends nothing (AC #5); a row opens on a plain click outside its link and not on a Ctrl click, its title links to the task's own address with the Tasks list name, and an open question shows the mark (AC #3).
- web-milestones-page-unassigned-filter.test.tsx: read the count from the group header; the group's name; Board and List addresses unchanged.
- web-task-detail-deeplink.test.tsx: "Search tasks", "Show all 14 tasks", "Show less".

**Checks**
bun run check:types, bun run check ., the focused tests, bun run test compared with the known failures; the built page in headless Chrome at 1440 and 390 px, light and dark, writable and read-only; codehygiene on the changed files.

**Open questions**
Name of the no-milestone group ("No milestone" proposed); progress on that group (none proposed); status counts in milestone headers (kept, proposed); the open-questions mark on rows (yes, proposed); the shared pieces above; whether rows of tasks that cannot be changed here stop being draggable; the search field's label.
<!-- SECTION:PLAN:END -->
