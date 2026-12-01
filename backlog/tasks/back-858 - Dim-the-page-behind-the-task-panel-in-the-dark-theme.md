---
id: BACK-858
title: Dim the page behind the task panel in the dark theme
status: Done
assignee:
  - '@claude'
created_date: '2026-12-01T21:42:34Z'
updated_date: '2026-12-01T21:46:50Z'
labels:
  - web
dependencies:
  - BACK-844
references:
  - src/web/components/Layout.tsx
  - src/web/components/Modal.tsx
modified_files:
  - src/web/components/Layout.tsx
type: enhancement
ordinal: 451000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
A task opened from a list comes in as a side panel over the page, and the page behind is dimmed so the panel reads as the layer in front. The dimming is the same 25 percent black in both themes. On the near-black page of the dark theme that moves the color by a few steps only, so the list behind looks as active as the panel. Dialogs already dim more strongly in dark than in light for the same reason.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 In the dark theme the page behind an open task panel is clearly darker than the same page without a panel, about as clearly as in the light theme
- [x] #2 The light theme looks as it does today
- [x] #3 The panel over a project page and the panel over the Overview dim the same way, from one definition
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. In `TaskPageLayer` (src/web/components/Layout.tsx), the one place that draws the layer behind a task panel for project pages and for the Overview, keep the 25 percent black for light and add a stronger black for dark, the way `Modal` already does with `bg-black/40 dark:bg-black/60`.
2. Check the result in a browser in both themes over a project list and over the Overview.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Checked in a browser on a three-project demo workspace, 1440 by 900, with the task panel open over a project list and over the Overview. Color of the dimmed panel background, before and after: light 191,191,191 and 191,191,191 (unchanged); dark 10,20,29 and 5,10,15. In dark the text of the list behind is now visibly subdued. The dark value is the one Modal already uses for its backdrop.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
The layer behind an open task panel now dims with 60 percent black in the dark theme and keeps 25 percent black in light. It is one class on `TaskPageLayer` in src/web/components/Layout.tsx, which draws the layer for project pages and for the Overview, so both dim the same way. Before, the 25 percent black moved the near-black dark page by a few color steps only and the list behind looked as active as the panel.

Verification: browser check in light and dark over a project list and over the Overview (measured colors are in the notes), `bun run check:types`, `bun run check .` and the task page tests (69 pass). No test was added: the change is one color value with no rule to assert.
<!-- SECTION:FINAL_SUMMARY:END -->
