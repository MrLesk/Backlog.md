---
id: BACK-842
title: Make board columns accept drops across the visible board
status: Done
assignee:
  - '@codex'
created_date: '2026-11-29T22:03:00Z'
updated_date: '2026-11-29T22:05:00Z'
labels:
  - web
dependencies: []
references:
  - src/web/components/Board.tsx
  - src/web/components/TasksPage.tsx
modified_files:
  - src/web/components/TasksPage.tsx
  - src/web/components/Board.tsx
type: bug
ordinal: 438000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
A short or filtered board leaves blank space below every status column. The columns end partway down the panel, so a person who drops a card near the bottom of its destination column sees no change. The approved board design fills the available height with the columns.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 On a standard board with few visible tasks, each status column fills the available height and a drop near its bottom moves the card to that status.
- [x] #2 Milestone lanes keep their content-based height. On a narrow screen, the board remains horizontally scrollable and the drop works in the visible part of the target column.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Let the Tasks page pass its available height to the standard Board. Stretch the column grid to that height while its content can still grow. Keep the current scrolling and milestone lane layout. Verify by dragging to the bottom in Chrome at desktop and narrow widths, checking the status from the CLI, and running the board regression suite.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Browser regression check: in a temporary project, filter the ordinary board to a single To Do card, then drag it into In Progress 12 pixels above the bottom of the panel. At 1440×900 the column originally ended at y=550 and at 390×844 at y=638. Both drops sent no request and the CLI still reported To Do. With the fix the columns end at the panel bottom (y=891 and y=835). Each drop sent one reorder request and the CLI reported In Progress. Milestone columns remained 384 pixels tall in the same fixture. A taller board, milestone lanes, the list and the no-results state kept their scroll behavior and page width at both sizes. The DOM suite uses jsdom with no layout engine, so the check uses real browser hit-testing and native drag rather than an assertion on utility classes.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
The status columns of an ordinary board fill the visible panel, including the area beneath the last card. Milestone lanes keep their natural height. Verified with real Chrome drags at desktop and narrow widths, 99 focused tests, type checking, Biome and a compiled build.
<!-- SECTION:FINAL_SUMMARY:END -->
