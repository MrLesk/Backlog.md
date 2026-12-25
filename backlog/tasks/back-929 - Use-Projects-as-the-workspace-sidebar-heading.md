---
id: BACK-929
title: Use Projects as the workspace sidebar heading
status: Done
assignee:
  - '@codex'
created_date: '2026-12-12T00:19:05Z'
updated_date: '2026-12-12T00:20:23Z'
labels: []
dependencies: []
references:
  - src/web/components/WorkspaceNavigation.tsx
modified_files:
  - src/web/components/WorkspaceNavigation.tsx
  - src/web/i18n/locales/en.ts
  - src/web/i18n/locales/es.ts
  - src/web/i18n/locales/fr.ts
  - src/web/i18n/locales/de.ts
  - src/web/i18n/locales/pt-BR.ts
  - src/web/i18n/locales/it.ts
  - src/web/i18n/locales/ja.ts
  - src/web/i18n/locales/zh-CN.ts
  - src/web/i18n/locales/ko.ts
type: enhancement
ordinal: 509000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The sidebar lists nested Backlog projects. Calling them repositories makes the same projects appear different from the ones in search, the workspace overview and the terminal.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The workspace sidebar heading reads Projects in English and uses the existing local term for projects in each supported language.
- [x] #2 Project navigation and repository-specific wording elsewhere are unchanged.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Rename the workspace tree heading and its navigation key, matching the Projects translation used by search and overview in all nine languages. Leave links and other repository wording unchanged.

2. Compare the nine translations, run the focused workspace tests, types and lint, then check the heading and nested links in the shared preview.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Compared the sidebar label with search and overview in all nine dictionaries. Verified the Projects heading, both parent groups and all seven project destinations in the compiled Orbit Cloud preview. Only the heading and its translations changed.

All five workspace overview tests passed. Type checking, Biome and the CLI build passed. Code hygiene reported no issues on the changed lines.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
The workspace sidebar uses Projects in all supported languages. Verified the label and links in the browser and checked translations against the workspace overview and search.
<!-- SECTION:FINAL_SUMMARY:END -->
