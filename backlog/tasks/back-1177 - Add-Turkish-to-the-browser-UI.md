---
id: BACK-1177
title: Add Turkish to the browser UI
status: Done
assignee:
  - '@victorioustr'
created_date: '2026-12-29T12:22:16Z'
updated_date: '2026-12-29T12:46:45Z'
field_updated_at:
  status: '2026-12-29T12:25:41.269Z'
  assignee: '2026-12-29T12:27:38.891Z'
  content: '2026-12-29T12:46:45.223Z'
labels: []
dependencies: []
type: enhancement
ordinal: 711000
workflow_history:
  - at: '2026-12-29T12:22:17Z'
    status: In Progress
  - at: '2026-12-29T12:25:41Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Turkish speakers can use the browser UI in their own language.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Turkish is selectable in the language switcher and chosen automatically for tr browser languages
- [x] #2 Every UI string and editor toolbar label has a Turkish translation
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Add `src/web/i18n/locales/tr.ts` with every `en.ts` key.
2. Register `tr` in `src/web/i18n/index.ts` (locale list, dictionary, browser fallback).
3. Add Turkish editor toolbar labels and list TR in the README.
<!-- SECTION:PLAN:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Added the tr locale (all dictionary keys and editor toolbar labels) and listed Turkish in the README. Types, Biome and the 6 related web test files pass; key and placeholder parity checked; home page checked in a browser.
<!-- SECTION:FINAL_SUMMARY:END -->
