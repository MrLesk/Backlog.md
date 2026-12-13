---
id: BACK-973
title: Unify the decision review drawer and full-page reader
status: Done
assignee:
  - '@codex'
created_date: '2026-12-13T21:42:15Z'
updated_date: '2026-12-13T21:57:30Z'
field_updated_at:
  status: '2026-12-13T21:57:30.103Z'
  content: '2026-12-13T21:57:30.103Z'
labels: []
dependencies: []
references:
  - markdown-viewer
  - src/web/components/DecisionReviewDrawer.tsx
  - src/web/components/DecisionReader.tsx
modified_files:
  - src/test/web-records-2-0.test.tsx
  - src/web/components/DecisionContent.tsx
  - src/web/components/DecisionReview.tsx
  - src/web/components/DecisionReader.tsx
  - src/web/components/DecisionPageLayout.tsx
  - src/web/components/DecisionReviewDrawer.tsx
  - src/web/components/RecordInspectPanel.tsx
  - src/test/web-project-overview.test.tsx
  - src/web/i18n/locales/de.ts
  - src/web/i18n/locales/en.ts
  - src/web/i18n/locales/es.ts
  - src/web/i18n/locales/fr.ts
  - src/web/i18n/locales/it.ts
  - src/web/i18n/locales/ja.ts
  - src/web/i18n/locales/ko.ts
  - src/web/i18n/locales/pt-BR.ts
  - src/web/i18n/locales/zh-CN.ts
type: enhancement
ordinal: 552000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The overview drawer presents a second visual design for the same decision. The Markdown background clashes with the panel, section headings are larger than the title and proposal status is repeated. The two surfaces build the same sections but offer different actions for configured statuses.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The drawer and page use one themed reading layout with the title first in the visual hierarchy, aligned sections and no repeated proposal status on the drawer.
- [x] #2 The active project controls which actions are available. The correct decision is updated, repeat submissions are guarded, keyboard dismissal works and errors remain visible.
- [x] #3 Check both views with Orbit in Chrome, including narrow windows, and run related web tests, type checking and lint.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Compare both readers in the Orbit workspace, including another project with the same decision number. Verify the selected owner, full-page destination and save target.
2. Reuse section generation, typography and theme. Simplify the drawer heading and put the review actions together. Align available actions and keyboard and save handling with the page.
3. Exercise normal, limited and failed status updates. Review desktop and narrow Chrome captures and run type checking, Biome and relevant web tests.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
The drawer exposed Reject on a project configured for Accept only. The new rendering test failed there before the change. It now verifies the owner's endpoint, only one write for two clicks and recovery from a refused save. Verified the W3C proposal in Orbit at desktop and 390 px in Chrome. Escape restored the selected proposal. Full page showed the same record. Accept removed just that row, left the child decision with the same ID alone and refreshed an open copy. 38 web tests, Bun types, TypeScript, Biome, compiled build and Code Hygiene passed.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Use one themed reader for decision sections in the drawer, the record inspector and the full page. Use the owner's configured statuses for review actions. The drawer shows status and date once with persistent controls. Failed updates keep the record open and expose the error.
<!-- SECTION:FINAL_SUMMARY:END -->
