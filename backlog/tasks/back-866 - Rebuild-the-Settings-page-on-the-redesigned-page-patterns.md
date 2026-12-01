---
id: BACK-866
title: Rebuild the Settings page on the redesigned page patterns
status: To Do
assignee:
  - '@claude'
created_date: '2026-12-01T21:43:04Z'
labels:
  - web
dependencies:
  - BACK-862
references:
  - src/web/components/Settings.tsx
  - src/web/components/PropertySelect.tsx
  - src/web/components/RecordPage.tsx
type: enhancement
ordinal: 459000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The Settings page kept the layout it had before the redesign and only took the new colors: a large title over a centered stack of shadowed cards, full-width fields that are taller than every other control in the app, Title Case labels, and a line of supporting text under most fields that restates the label. The settings and their rules stay as they are. The page should use the page header, the controls and the wording of the redesigned pages.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The page header matches the redesigned list pages: the title Settings at the left on the shared page gutters
- [ ] #2 Settings are grouped under section captions and separated by hairlines, in one column at the left of the page, without shadowed cards
- [ ] #3 Each setting is a row with its label and its control, and the controls are the shared ones in their compact sizes
- [ ] #4 Labels and section names use sentence case; supporting text stays only where it prevents an error and never restates the label
- [ ] #5 Every setting the page offers today is still there, and saving, validation and error messages behave as they do today
- [ ] #6 A read-only browser shows the page as it does today, without controls that cannot save
- [ ] #7 At 390 px nothing scrolls sideways and every control stays usable
- [ ] #8 The page reads correctly in light and dark with the shared tokens only
- [ ] #9 The existing Settings tests pass, changed only where they named the old markup
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 bun run check:types passes when TypeScript touched
- [ ] #2 bun run check . passes when formatting/linting touched
- [ ] #3 bun test (or scoped test) passes
<!-- DOD:END -->
