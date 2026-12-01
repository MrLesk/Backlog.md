---
id: BACK-864
title: Rebuild the Drafts page on the redesigned page patterns
status: To Do
assignee:
  - '@claude'
created_date: '2026-12-01T21:42:56Z'
labels:
  - web
dependencies:
  - BACK-862
references:
  - src/web/components/DraftsList.tsx
  - src/web/components/TaskList.tsx
  - src/web/components/RecordPage.tsx
type: enhancement
ordinal: 457000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The Drafts page kept the layout it had before the redesign and only took the new colors: a large "Draft Tasks" title, one tall card per draft with the full created date and time, and a large "Promote to Task" button on every card. Drafts are tasks that are not on the board yet, and the Tasks list already has a row for a task. The page should read as that list does.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The page header matches the redesigned list pages: the title Drafts with the number of drafts and a compact primary button that adds a draft, on the shared page gutters
- [ ] #2 Each draft is a row in the look of a Tasks list row, with the draft mark, ID, title, labels and the compact date
- [ ] #3 A row opens the draft as a card does today, including opening it in a new tab
- [ ] #4 Promoting a draft to a task is available on its row without opening the draft and behaves as it does today
- [ ] #5 With no drafts the page says so in one line and still offers the button that adds a draft
- [ ] #6 Labels use sentence case on the page and in the dialog that creates a task or a draft
- [ ] #7 At 390 px nothing scrolls sideways and no control is cut off
- [ ] #8 The page reads correctly in light and dark with the shared tokens only
- [ ] #9 The existing Drafts tests pass, changed only where they named the old markup
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 bun run check:types passes when TypeScript touched
- [ ] #2 bun run check . passes when formatting/linting touched
- [ ] #3 bun test (or scoped test) passes
<!-- DOD:END -->
