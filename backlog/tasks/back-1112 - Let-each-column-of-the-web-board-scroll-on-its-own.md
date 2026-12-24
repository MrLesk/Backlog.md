---
id: BACK-1112
title: Let each column of the web board scroll on its own
status: In Progress
assignee:
  - '@rahuldhangar'
created_date: '2026-12-24T12:35:12Z'
updated_date: '2026-12-24T12:35:59Z'
field_updated_at:
  content: '2026-12-24T12:35:59.140Z'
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
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
All columns of the web board scroll together, so reaching the last card of a long column moves the short columns and every column heading out of view. An optional setting, off by default, lets each column scroll on its own.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 With scrollBoardColumns on, from the md breakpoint up, only the cards of the column under the pointer scroll and every column heading stays visible
- [x] #2 With the setting off, which is the default, the board scrolls as before
- [x] #3 Milestone lanes and narrow screens keep scrolling as one page
- [x] #4 The setting can be changed in the browser Settings and with backlog config set
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Add scrollBoardColumns beside hideEmptyColumns in the config schema, file and Settings page. TasksPage decides when it applies and passes it to Board. BoardColumnGrid limits the height of the row and TaskColumn scrolls its cards. Measure the layout in a real browser, because jsdom has no layout engine.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Measured with a compiled build in headless Chrome on Windows, with 40, 2, 0 and 25 tasks in four columns. At 1440x900 a 600 px wheel scroll over the first column moved every heading to y=-413 with the setting off. With it on, only that column scrolled and every heading stayed at y=187. At 390x844 both states gave the same positions. Milestone lanes scrolled as one page with the setting on. A window 380 px high keeps a minimum board height and scrolls the page as well.

Dragging a card into the middle of a scrolled column placed it at the drop position and kept the scroll offset. The column menu was not cut off, and focusing the last card brought it into view.

Tests on Windows: config, server settings and all DOM tests pass. The full suite has failures here (symlinks, terminal and clipboard tests) that also occur on unchanged main. Not checked: Firefox, Safari, macOS, Linux and touch input.
<!-- SECTION:NOTES:END -->
