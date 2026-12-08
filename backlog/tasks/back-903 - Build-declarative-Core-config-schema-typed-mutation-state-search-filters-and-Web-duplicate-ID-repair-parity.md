---
id: BACK-903
title: >-
  Build declarative Core config schema, typed mutation state, search filters,
  and Web duplicate-ID repair parity
status: Done
assignee:
  - '@antigravity'
created_date: '2026-12-08T21:46:03Z'
updated_date: '2026-12-08T22:26:17Z'
labels: []
dependencies:
  - BACK-902
references:
  - src/cli.ts
  - src/server/project.ts
  - src/web/components/Settings.tsx
  - src/core/duplicate-task-repair.ts
  - src/web/components/DuplicateIdRepairModal.tsx
modified_files:
  - src/core/config-schema.ts
  - src/core/mutation-state.ts
  - src/core/search-filters.ts
  - src/core/init.ts
  - src/server/record-responses.ts
  - src/web/components/Settings.tsx
  - src/core/duplicate-task-repair.ts
  - src/file-system/operations.ts
  - src/web/lib/api.ts
  - src/core/backlog.ts
  - src/server/project.ts
  - src/cli.ts
  - src/web/i18n/locales/en.ts
  - src/web/i18n/locales/de.ts
  - src/web/i18n/locales/es.ts
  - src/web/i18n/locales/fr.ts
  - src/web/i18n/locales/it.ts
  - src/web/i18n/locales/ja.ts
  - src/web/i18n/locales/ko.ts
  - src/web/i18n/locales/pt-BR.ts
  - src/web/i18n/locales/zh-CN.ts
  - src/web/components/DuplicateIdWarning.tsx
  - src/web/components/DuplicateIdRepairModal.tsx
  - src/test/web-duplicate-id-repair.test.tsx
  - src/test/server-duplicate-repair.test.ts
  - src/test/core-state-machines.test.ts
priority: high
type: feature
ordinal: 483000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Configuration parsing, mutability tiers, and filesystemOnly cascade logic are duplicated across cli.ts, server/project.ts, and Settings.tsx; partial two-phase filesystem/git failures rely on untyped properties attached to Error instances; search query filter validation is duplicated between BrowserProject and static ApiClient; and Web duplicate-ID repair only covers task IDs even though doctor already plans and repairs duplicate doc-N and decision-N IDs.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Pure browser-safe src/core/config-schema.ts unifies config descriptors, mutability tiers, value parsing/formatting, and the filesystemOnly cascade across CLI, HTTP server, and Web Settings
- [x] #2 Pure browser-safe src/core/mutation-state.ts and src/core/search-filters.ts replace untyped Error property casting and duplicated search filter parsing across Core, Server, and Web
- [x] #3 Web duplicate-ID detection and repair (/api/tasks/duplicates, DuplicateIdWarning, DuplicateIdRepairModal) surface and atomically repair duplicate doc-N and decision-N IDs alongside duplicate task IDs
- [x] #4 Focused config, mutation-state, search-filter, duplicate-repair, and i18n tests pass alongside check:types, Biome, codehygiene, and build
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Create pure browser-safe src/core/config-schema.ts unifying BacklogConfig descriptors, mutability tiers, CLI parsing, display formatting, validation, and the filesystemOnly cascade across CLI, HTTP server, and Web Settings.
2. Create pure browser-safe src/core/mutation-state.ts and src/core/search-filters.ts replacing untyped Error property mutations/casts and duplicated search query filter parsing across Core, Server, and Web.
3. Extend duplicate-ID repair plan/execution and Web DuplicateIdWarning + DuplicateIdRepairModal so duplicate doc-N and decision-N IDs surface and repair atomically alongside duplicate task IDs.
4. Verify with focused config, search, mutation-state, duplicate-repair, and i18n tests plus full check:types, Biome, codehygiene, and build.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Verified bun --check (0 errors across all 46 touched files in BACK-900, BACK-902, and BACK-903; note concurrent sibling task BACK-904 has in-progress edits on unrelated doc-type files), Biome check (0 issues across all our touched files and lines), codehygiene (0 findings on all created modules and touched spans), 9-locale i18n dictionary parity (739 keys), browser-bundle purity (zero node:/bun imports across all 5 new Core modules), and 247/247 passing tests across 18 suites.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Created pure browser-safe src/core/config-schema.ts (declarative config descriptors, mutability tiers, CLI get/set/list formatting and parsing, browser update filtering, Settings validators, and applyFilesystemOnlyCascade), src/core/mutation-state.ts (typed partial mutation error state replacing untyped Error property casting across FileSystem, Core, Server, and Web), and src/core/search-filters.ts (shared search query and filter normalization across BrowserProject and static ApiClient). Extended duplicate-ID preview and execution (combineDuplicateRepairPlans, Core.previewProjectDuplicateIdRepair, Core.repairProjectDuplicateIds, /api/tasks/duplicates, DuplicateIdWarning, and DuplicateIdRepairModal) so duplicate doc-N and decision-N IDs surface and repair atomically in the browser alongside duplicate task IDs.
<!-- SECTION:FINAL_SUMMARY:END -->
