---
id: BACK-863
title: Rebuild the Milestones page on the redesigned page patterns
status: To Do
assignee:
  - '@claude'
created_date: '2026-12-01T21:42:52Z'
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
