---
id: BACK-865
title: Rebuild the Statistics page on the redesigned page patterns
status: To Do
assignee:
  - '@claude'
created_date: '2026-12-01T21:43:00Z'
labels:
  - web
dependencies:
  - BACK-862
references:
  - src/web/components/Statistics.tsx
  - src/web/components/StatusMark.tsx
  - src/web/components/PriorityBars.tsx
  - src/web/components/TaskList.tsx
type: enhancement
ordinal: 458000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The Statistics page kept the layout it had before the redesign and only took the new colors: a centered title with a subtitle that restates it, large tiles with decorative icons, status and priority shown as text pills with clock and star icons where the rest of the app uses the status mark and the priority bars, and Title Case headings. The numbers are right. The page should present them in the manner of the redesigned pages.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The page header matches the redesigned list pages: the title Statistics at the left on the shared page gutters, with no subtitle
- [ ] #2 The totals are compact figures with mono numbers and no decorative icons
- [ ] #3 The status breakdown uses the status marks in workflow order, and the priority breakdown uses the priority bars
- [ ] #4 The recently created and recently updated lists use the look of a Tasks list row, open the task as a list row does, and show the compact date
- [ ] #5 Every number equals the number the page shows today for the same project
- [ ] #6 Headings use sentence case and no text repeats a heading
- [ ] #7 At 390 px nothing scrolls sideways
- [ ] #8 The page reads correctly in light and dark with the shared tokens only
- [ ] #9 The existing Statistics tests pass, changed only where they named the old markup
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 bun run check:types passes when TypeScript touched
- [ ] #2 bun run check . passes when formatting/linting touched
- [ ] #3 bun test (or scoped test) passes
<!-- DOD:END -->
