---
id: BACK-967
title: Make the project treemap in Statistics readable at different sizes
status: Done
assignee:
  - '@codex'
created_date: '2026-12-13T18:09:09Z'
updated_date: '2026-12-13T18:19:46Z'
field_updated_at:
  status: '2026-12-13T18:19:46.542Z'
  content: '2026-12-13T18:19:46.542Z'
labels: []
dependencies: []
references:
  - src/web/components/StatisticsSections.tsx
  - src/web/components/charts/TreemapChart.tsx
modified_files:
  - src/test/web-statistics-studio.test.tsx
  - src/web/i18n/locales/en.ts
  - src/web/i18n/locales/de.ts
  - src/web/i18n/locales/es.ts
  - src/web/i18n/locales/fr.ts
  - src/web/i18n/locales/it.ts
  - src/web/i18n/locales/ja.ts
  - src/web/i18n/locales/ko.ts
  - src/web/i18n/locales/pt-BR.ts
  - src/web/i18n/locales/zh-CN.ts
  - src/web/components/charts/TreemapChart.tsx
  - src/web/components/StatisticsSections.tsx
  - src/web/styles/treemap.css
  - src/web/styles/source.css
type: bug
ordinal: 546000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
In the workspace Statistics view, the treemap cuts off the readiness labels in the smaller Orbit Cloud projects. Strong outlines and fills dominate the chart, and an unlabeled completion percentage next to an open count reads as the percentage still open.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The project chart uses the existing theme, quieter colors and readable project names and counts at desktop and narrow widths, without partially displayed status labels.
- [x] #2 Open and ready counts are distinct, and percentages shown alongside open tasks in the portfolio are clearly identified as completion.
- [x] #3 The chart still sizes projects by open work and links to the correct project statistics, including for keyboard users. Full details remain available for small tiles.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Reproduce clipping in the workspace view and check how project readiness, completion and navigation are sourced.
2. Keep the proportional chart and links. Adapt the contents to the space available in each tile, soften the colors and label completion explicitly in the portfolio.
3. Exercise project links and the visible metrics in the Statistics flow. Verify light and dark themes at wide and narrow sizes on Orbit Cloud and run the code checks.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Measured the two smallest badges at 4px for 20px of text. Reproduced a navigation failure on the original instance too. The portfolio links to other projects changed the address while leaving the workspace Overview active. Direct visits mounted the correct project. Check the destination screen for both tiles and matching table links.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
The workspace chart keeps areas proportional to open tasks. Soft colors, adaptive labels and separate open and ready counts replace the clipped badges. The project table labels completion. Both views now open the selected project instead of leaving the workspace Overview active. Verified the five Orbit Cloud projects, keyboard focus, clicks, Back, nested statistics and filtered task links in the browser. Tested at eight widths from 320 to 1920 pixels in Chromium and WebKit across dark and light themes. The regression test failed before the fixes. All 250 DOM tests, type checking, Biome and the CLI build passed.
<!-- SECTION:FINAL_SUMMARY:END -->
