---
id: BACK-941
title: Offer a Groma upgrade when the installed CLI lacks embedded map support
status: Done
assignee:
  - '@codex'
created_date: '2026-12-12T13:11:56Z'
updated_date: '2026-12-12T13:20:56Z'
labels: []
dependencies: []
references:
  - src/server/groma-plugin.ts
  - src/web/components/ArchitecturePage.tsx
modified_files:
  - src/test/server-groma-plugin.test.ts
  - src/test/web-groma-architecture.test.tsx
  - src/types/groma.ts
  - src/server/groma-plugin.ts
  - src/web/lib/api.ts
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
  - src/cli.ts
  - src/guidelines/human-instructions/overview.md
type: bug
ordinal: 521000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
When a user opens Architecture with an older Groma executable, Backlog tries to start a map that the CLI cannot serve. Check the available features and let the user upgrade and return to the requested map.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Check groma web --help for the required --no-scan option without comparing versions. Theme files stay optional. Do not start an unsupported viewer.
- [x] #2 Distinguish a missing command from one that needs an upgrade. Offer the existing local install path and manual recovery with the same permissions.
- [x] #3 Check the selected command after installation and on Check again. Keep the requested project and element through a failed upgrade and a successful recovery.
- [x] #4 Verify against the released CLI and the development CLI in isolation, including fresh map setup and an existing map.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Cover detection, manual recovery and a failed upgrade with focused server and browser tests.
2. Share a web option check across status, startup and installation. Show an upgrade action in Architecture and keep the requested target.
3. Verify with the two Groma builds in an isolated workspace and check the existing playground.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Reproduced HTTP 503 on the Storefront Web map with the published Groma 0.8.0. The development build also reports 0.8.0 and supports web --no-scan.

The new server and browser regression tests failed before the fix. Afterward 54 focused tests passed across seven files, including optional themes, manual recovery, local-only upgrades and project links. Type checks, Biome, the CLI build and Code Hygiene passed on the changed code. Verified the compiled browser help and human guide.

Used the published CLI and a Bun-linked development build in disposable projects. Simulated only the package manager. Leaving the same old command active kept the upgrade prompt. Switching to the development build reopened Saved Wishlist Drawer and STORE-1 in the browser. A fresh project reached Groma setup without a scan. The shared playground accepts the linked build.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Backlog checks groma web --help for --no-scan before opening a map. Architecture now offers an upgrade when this option is missing, checks the active command after installation and preserves the selected project and element. An active viewer can be reused without another check.
<!-- SECTION:FINAL_SUMMARY:END -->
