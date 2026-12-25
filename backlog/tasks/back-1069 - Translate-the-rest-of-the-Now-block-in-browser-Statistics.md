---
id: BACK-1069
title: Translate the rest of the Now block in browser Statistics
status: Done
assignee:
  - '@claude'
created_date: '2026-12-16T01:54:28Z'
updated_date: '2026-12-16T02:02:46Z'
field_updated_at:
  status: '2026-12-16T02:02:46.336Z'
  assignee: '2026-12-16T01:58:33.517Z'
  content: '2026-12-16T02:02:44.206Z'
labels: []
dependencies:
  - BACK-1068
references:
  - src/web/components/Statistics.tsx
  - src/web/i18n/locales/en.ts
modified_files:
  - src/test/web-statistics-studio.test.tsx
  - src/web/i18n/locales/zh-CN.ts
  - src/web/i18n/locales/en.ts
  - src/web/i18n/locales/de.ts
  - src/web/i18n/locales/es.ts
  - src/web/i18n/locales/fr.ts
  - src/web/i18n/locales/it.ts
  - src/web/i18n/locales/ja.ts
  - src/web/i18n/locales/ko.ts
  - src/web/i18n/locales/pt-BR.ts
  - src/web/components/Statistics.tsx
type: bug
ordinal: 648000
workflow_history:
  - at: '2026-12-16T01:54:38Z'
    status: To Do
  - at: '2026-12-16T01:58:33Z'
    from: To Do
    status: In Progress
  - at: '2026-12-16T02:02:44Z'
    checked: {ac: [1, 2, 3], dod: [1, 2, 3]}
  - at: '2026-12-16T02:02:46Z'
    from: In Progress
    status: Done
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Browser Statistics' Now block still shows English in every language: the "Now" heading, "Live board queue" and the drafts row ("Drafts to triage (N)", "oldest Nd", "Open drafts"). BACK-1068 moved the tile counts and titles to locale keys with singular and plural forms; these texts are still written inline in src/web/components/Statistics.tsx.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The Now block shows no English text when another shipped language is selected.
- [x] #2 The drafts row's counts read naturally for 0, 1 and many.
- [x] #3 The English text is unchanged.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. In the Now block of src/web/components/Statistics.tsx, move the remaining inline English to locale keys, as BACK-1068 did for the tiles: the "Now" heading, "Live board queue", and in CollapsibleDraftsSection "Drafts to triage (N)" (a count, so One/Other keys through tPlural), "oldest Nd" and "Open drafts". Each draft's age in the opened list ("Nd") reuses the existing stats.daysShort key. English text stays as it is.
2. Real translations in all nine locales. Day abbreviations follow stats.daysShort; "board" and "drafts" follow the existing tasks.board and stats.drafts words.
3. Test: extend the Now block test in src/test/web-statistics-studio.test.tsx with one draft, and check the heading caption, drafts row, Open drafts link and draft age in English (unchanged) and French (singular for one draft). Show it failing first.
4. Types, Biome, focused statistics tests (no full suite), codehygiene.
<!-- SECTION:PLAN:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
The browser Statistics Now block now shows no English when another language is selected. The English text is unchanged.

The "Now" heading, "Live board queue" and the drafts row ("Drafts to triage (N)", "oldest Nd", "Open drafts") were written inline in src/web/components/Statistics.tsx. They are now locale keys with real translations in all nine locales, placed next to the BACK-1068 tile keys so the whole Now block's text sits together. The draft count uses One/Other keys through tPlural, so French, German, Spanish, Italian and Portuguese name one draft in the singular. Each draft's age in the opened list ("Nd") reuses the existing stats.daysShort key.

Test: the Now block test in src/test/web-statistics-studio.test.tsx now has one draft and checks the heading caption, drafts row, Open drafts link and draft age in English (unchanged) and French ("Brouillon à trier (1)", "plus ancien 4j", "4j"). The French half failed before the change. In the browser, on a throwaway copy of the playground, the block read fully translated in French, Japanese and German and unchanged in English.
<!-- SECTION:FINAL_SUMMARY:END -->
