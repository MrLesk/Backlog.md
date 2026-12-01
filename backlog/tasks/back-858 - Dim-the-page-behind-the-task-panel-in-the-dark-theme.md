---
id: BACK-858
title: Dim the page behind the task panel in the dark theme
status: To Do
assignee:
  - '@claude'
created_date: '2026-12-01T21:42:34Z'
labels:
  - web
dependencies:
  - BACK-844
references:
  - src/web/components/Layout.tsx
  - src/web/components/Modal.tsx
type: enhancement
ordinal: 451000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
A task opened from a list comes in as a side panel over the page, and the page behind is dimmed so the panel reads as the layer in front. The dimming is the same 25 percent black in both themes. On the near-black page of the dark theme that moves the color by a few steps only, so the list behind looks as active as the panel. Dialogs already dim more strongly in dark than in light for the same reason.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 In the dark theme the page behind an open task panel is clearly darker than the same page without a panel, about as clearly as in the light theme
- [ ] #2 The light theme looks as it does today
- [ ] #3 The panel over a project page and the panel over the Overview dim the same way, from one definition
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 bun run check:types passes when TypeScript touched
- [ ] #2 bun run check . passes when formatting/linting touched
- [ ] #3 bun test (or scoped test) passes
<!-- DOD:END -->
