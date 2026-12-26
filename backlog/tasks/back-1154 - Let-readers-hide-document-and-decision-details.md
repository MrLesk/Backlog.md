---
id: BACK-1154
title: Let readers hide document and decision details
status: Done
assignee:
  - '@codex'
created_date: '2026-12-26T18:35:39Z'
updated_date: '2026-12-26T18:38:21Z'
field_updated_at:
  status: '2026-12-26T18:38:21.168Z'
  content: '2026-12-26T18:38:21.168Z'
labels: []
dependencies: []
references:
  - https://github.com/MrLesk/Backlog.md/issues/1426
  - src/web/components/RecordPage.tsx
modified_files:
  - src/test/web-records-2-0.test.tsx
  - src/web/components/RecordPage.tsx
  - src/web/i18n/locales/de.ts
  - src/web/i18n/locales/en.ts
  - src/web/i18n/locales/es.ts
  - src/web/i18n/locales/fr.ts
  - src/web/i18n/locales/it.ts
  - src/web/i18n/locales/ja.ts
  - src/web/i18n/locales/ko.ts
  - src/web/i18n/locales/pt-BR.ts
  - src/web/i18n/locales/zh-CN.ts
  - src/web/styles/source.css
type: feature
ordinal: 699000
workflow_history:
  - at: '2026-12-26T18:35:42Z'
    status: In Progress
  - at: '2026-12-26T18:38:21Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Wide tables have little room beside the details column in the browser. Hiding that column needs to give its space back to the reader.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Readers can collapse and expand the details of a document or decision with a labelled control only when details exist.
- [x] #2 Collapsed readers use the available width. Expanding restores the headings, links and properties.
- [x] #3 The choice survives navigation and reloads in the same browser.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Use the shared record reader and its existing header buttons. Keep the outline mounted, remove the width limit while hidden, and remember the choice locally. Check a wide table, both readers, navigation and reload.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
All 33 browser record tests passed, including a new case that failed before the toggle existed. In Chromium, the sample table grew from 720 to 1,226 pixels on both readers. Reload kept the choice, expanding restored the original width, and a 390-pixel viewport had no page overflow. Types, lint and the build passed.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
The header toggle hides details and gives their space to the content. Both readers share the same preference. Expanding restores the existing outline and properties.
<!-- SECTION:FINAL_SUMMARY:END -->
