---
id: BACK-1117
title: Let each column of the web board scroll on its own
status: Done
assignee:
  - '@rahuldhangar'
created_date: '2026-12-24T12:35:12Z'
updated_date: '2026-12-24T18:11:33Z'
field_updated_at:
  content: '2026-12-24T18:11:33.530Z'
  status: '2026-12-24T18:11:33.530Z'
labels: []
dependencies: []
references:
  - https://github.com/MrLesk/Backlog.md/issues/1373
type: feature
ordinal: 684000
workflow_history:
  - at: '2026-12-24T12:35:14Z'
    status: In Progress
  - at: '2026-12-24T12:35:59Z'
    checked: {ac: [1, 2, 3, 4], dod: [1, 2, 3]}
  - at: '2026-12-24T17:22:03Z'
    checked: {ac: [1, 2, 3]}
  - at: '2026-12-24T18:11:33Z'
    from: In Progress
    status: Done
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
All columns of the web board scrolled together, so reaching the last card of a long column moved the short columns and every column heading out of view. A card could then not be dropped into a short column, because that column was off screen. Each column now scrolls on its own. This is the only behaviour, without a setting, so there is one board to maintain and test.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 From the md breakpoint up, only the cards of the column under the pointer scroll and every column heading stays visible
- [x] #2 A card from a scrolled long column can be dropped into a short column
- [x] #3 Dragging a card does not open a sideways scroll bar in its column
- [x] #4 Milestone lanes and narrow screens keep scrolling as one page
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Board decides when columns scroll: always, except in milestone lanes, which stack several boards. BoardColumnGrid limits the height of the row and TaskColumn scrolls its cards. Measure the layout in a real browser, because jsdom has no layout engine.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Measured with compiled builds in headless Chrome, with 40, 2, 0 and 25 tasks in four columns.

Windows, first version with a setting: at 1440x900 only the column under the pointer scrolled and every heading stayed in place. At 390x844 and in milestone lanes the page scrolled as before.

macOS, this version: a card from To Do, scrolled down 3000 px, dropped into In Progress and To Do kept its position. Reordering inside the scrolled column works, and holding a card near the bottom of the cards scrolls the column. A dragged card is tilted, which opened a sideways scroll bar in its column, so the card list hides sideways overflow. Milestone lanes and 390x844 measure the same as main. A window 380 px high keeps a minimum board height and scrolls the page as well.

The mouse wheel no longer scrolls anything over a short column or blank space. The board of all workspace projects still scrolls as one page. Not checked: Firefox, Safari, Linux and touch input.

Only the cards give up height in a long column. Without that rule, a heading of several lines shrank to 32 px and overlapped the first card, and the Add task button shrank from 28 to 16 px. Both keep their full height now, checked with a three-line status name at 1440x900 and 1024x768.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Each column of the web board now scrolls on its own, so every column heading stays visible and a card from a long column can be dropped into a short one. Milestone lanes, narrow screens and the board of all workspace projects still scroll as one page. There is no setting for this.
<!-- SECTION:FINAL_SUMMARY:END -->
