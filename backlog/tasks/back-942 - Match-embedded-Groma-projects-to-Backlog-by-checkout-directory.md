---
id: BACK-942
title: Match embedded Groma projects to Backlog by checkout directory
status: Done
assignee:
  - '@codex'
created_date: '2026-12-12T13:50:11Z'
updated_date: '2026-12-12T13:58:50Z'
labels: []
dependencies: []
references:
  - src/server/groma-plugin.ts
  - src/web/components/ArchitecturePage.tsx
  - src/web/lib/groma-links.ts
modified_files:
  - src/test/server-workspace.test.ts
  - src/test/web-groma-architecture.test.tsx
  - src/types/groma.ts
  - src/server/groma-plugin.ts
  - src/web/lib/groma-links.ts
  - src/web/components/ArchitecturePage.tsx
  - src/web/i18n/locales/en.ts
  - src/web/i18n/locales/de.ts
  - src/web/i18n/locales/es.ts
  - src/web/i18n/locales/fr.ts
  - src/web/i18n/locales/it.ts
  - src/web/i18n/locales/ja.ts
  - src/web/i18n/locales/ko.ts
  - src/web/i18n/locales/pt-BR.ts
  - src/web/i18n/locales/zh-CN.ts
type: bug
ordinal: 522000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
A directory such as storefront_web has different IDs in Backlog and Groma. Opening Architecture gives a 404, a task reference selects the wrong element and a map pin loses its owning project.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Match registered projects by their actual checkout directories and preserve both products' existing IDs and public links.
- [x] #2 Use the correct Groma key for the project map, scoped component references and in-place navigation on the root and nested maps.
- [x] #3 Map task pins back to their owning Backlog project. Do not select unrelated or ambiguous projects by name or task ID.
- [x] #4 Verify differing keys with both CLIs and a browser. Keep same-key, single-project, install and upgrade flows working.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Reproduce the mismatched project route, task reference and pin in focused browser and server tests.
2. Match Backlog checkout directories to groma project list --json for the workspace and the displayed map. Translate keys only at the iframe boundary and leave public links unchanged.
3. Verify with real CLIs and temporary projects, then check navigation in the shared playground.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
A temporary storefront_web project is listed as storefront-web by Groma. The old project iframe returned 404, a task reference selected the system instead of the component and the return link lost its workspace project.

Regression tests failed before the fix for the map route, qualified component, task owner and unmatched checkout. The updated server and browser suites passed all 24 focused tests. Type checks, Biome, the CLI build and Code Hygiene passed.

Verified the project, parent and workspace maps with the two CLIs and a browser. Mounted storefront_web and storefront-web as separate checkouts. Groma used different keys on the parent and workspace maps. Both opened the correct component and returned to STORE-1. Verified the original link and all eight project views in Orbit Cloud.

Two simultaneous requests shared the first tab's project after a simulated install. Now they run the package manager once and each receives its own project status. No global installation changed.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Backlog matches Groma mounts by checkout directory. It keeps Backlog IDs in its links and translates project keys when opening a map or reading a task selection. Unmatched projects offer Check again without opening a different checkout.
<!-- SECTION:FINAL_SUMMARY:END -->
