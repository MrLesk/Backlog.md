---
id: BACK-843
title: Match desktop task titles to the approved List and Board design
status: Done
assignee:
  - '@codex'
created_date: '2026-11-29T22:11:00Z'
updated_date: '2026-11-29T22:13:00Z'
labels:
  - web
dependencies: []
references:
  - src/web/components/TaskCard.tsx
  - src/web/components/TaskList.tsx
modified_files:
  - src/web/components/TaskList.tsx
  - src/web/components/TaskCard.tsx
type: enhancement
ordinal: 438000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The approved task list and board use 13px Geist titles. The desktop browser renders them at 14px, causing titles in otherwise identical columns to wrap sooner and sometimes hide the end. Later reviews retained card metadata in the header and footer and kept title line heights steady.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Desktop List and Board render task titles at 13px and keep the existing title line spacing, card header alignment, and keyboard and pointer behavior.
- [x] #2 Narrow layouts preserve their existing font size and wrapping. The compiled UI is checked with real task titles and a 232px desktop sidebar comparison.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Use the 13px Geist size from the final design where the desktop sidebar is shown. Keep existing line boxes, card geometry, the priority header, and the narrow layout. Compare title wrapping from compiled builds on the same project with a 232px desktop sidebar and exercise task opening and card selection by keyboard.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
The design CSS gives List and Board titles 13px. BACK-829 keeps a 16px card header and recorded a 35px title offset. BACK-222 restored the previous card height when the title occupies the same number of lines. The card link therefore inherits one line height from its heading (1lh) and the List keeps its 20px line. Both sizes scale with the root font. BACK-684 and the updated BACK-829 tests place priority in the card header. Moving it beside the required dates would wrap 19 more of 210 card footers at 1280px with a 232px sidebar, and 163 more at 390px.

Compiled Chrome before and after on a copy of the project with 210 cards and 66 visible list rows. With a temporary 232px sidebar, the number of two-line card titles at 1440px went from 146 to 113; at 1280px the number clipped went from four to one. At 390px every task kept its original title size and line count. For every card the title offset held, and cards with the same line count kept the same height. At a 20px root font, 13px scales to 16.25px. Keyboard focus and Enter opened tasks in both themes; Shift+Enter still selected a board card, and clicking a title still opened it. Verified the type check, Biome, compiled build and 140 focused tests.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Desktop List and Board titles now use the approved 13px size at the default scale. More titles fit in a single line, and the existing line spacing and narrow-screen type remain intact.
<!-- SECTION:FINAL_SUMMARY:END -->
