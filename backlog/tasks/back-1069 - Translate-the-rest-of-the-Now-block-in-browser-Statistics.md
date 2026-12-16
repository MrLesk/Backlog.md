---
id: BACK-1069
title: Translate the rest of the Now block in browser Statistics
status: To Do
assignee: []
created_date: '2026-12-16T01:54:28Z'
labels: []
dependencies:
  - BACK-1068
references:
  - src/web/components/Statistics.tsx
  - src/web/i18n/locales/en.ts
type: bug
ordinal: 648000
workflow_history:
  - at: '2026-12-16T01:54:38Z'
    status: To Do
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Browser Statistics' Now block still shows English in every language: the "Now" heading, "Live board queue" and the drafts row ("Drafts to triage (N)", "oldest Nd", "Open drafts"). BACK-1068 moved the tile counts and titles to locale keys with singular and plural forms; these texts are still written inline in src/web/components/Statistics.tsx.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The Now block shows no English text when another shipped language is selected.
- [ ] #2 The drafts row's counts read naturally for 0, 1 and many.
- [ ] #3 The English text is unchanged.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 bun run check:types passes when TypeScript touched
- [ ] #2 bun run check . passes when formatting/linting touched
- [ ] #3 bun test (or scoped test) passes
<!-- DOD:END -->
