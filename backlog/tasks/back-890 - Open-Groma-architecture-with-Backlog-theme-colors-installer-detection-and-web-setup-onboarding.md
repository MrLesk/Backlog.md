---
id: BACK-890
title: >-
  Open Groma architecture with Backlog theme colors, installer detection, and
  web setup onboarding
status: Done
assignee: []
created_date: '2026-12-08T15:35:54Z'
updated_date: '2026-12-08T16:02:38Z'
labels: []
dependencies: []
references:
  - src/server/groma-plugin.ts
  - src/server/index.ts
  - src/web/components/ArchitecturePage.tsx
  - src/web/components/SideNavigation.tsx
  - src/web/components/WorkspaceNavigation.tsx
  - src/web/lib/api.ts
  - src/web/i18n/locales/en.ts
modified_files:
  - src/server/groma-themes.ts
  - src/server/groma-plugin.ts
  - src/server/index.ts
  - src/web/components/SideNavigation.tsx
  - src/web/components/WorkspaceNavigation.tsx
  - src/web/lib/api.ts
  - src/web/i18n/locales/en.ts
  - src/web/i18n/locales/es.ts
  - src/web/i18n/locales/fr.ts
  - src/web/i18n/locales/de.ts
  - src/web/i18n/locales/it.ts
  - src/web/i18n/locales/pt-BR.ts
  - src/web/i18n/locales/ja.ts
  - src/web/i18n/locales/ko.ts
  - src/web/i18n/locales/zh-CN.ts
  - src/web/components/ArchitecturePage.tsx
  - src/test/server-groma-plugin.test.ts
  - src/test/web-groma-architecture.test.tsx
type: feature
ordinal: 470000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Render embedded Groma 0.8 architecture maps and setup wizards in Backlog 2.0 light and dark theme colors via ephemeral Groma *.theme.json files, keep Architecture always discoverable in Backlog navigation, detect how Backlog was installed to offer one-click global groma.md installation when missing, and offer an on-demand setup CTA when groma/ is not initialized yet.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Backlog passes ephemeral backlog-light.theme.json and backlog-dark.theme.json files via groma web --theme-file and syncs ?theme=backlog-dark|backlog-light plus live { gromaTheme } updates when toggling Backlog light/dark mode
- [x] #2 Architecture is always visible in single-project and workspace sidebars
- [x] #3 GET /api/groma/status reports cliInstalled, architectureInitialized, running, and detected global installer (inferred from Backlog install path for bun, npm, or brew with PATH fallback), and POST /api/groma/install executes global groma.md installation in writable local mode
- [x] #4 ArchitecturePage renders a Backlog 2.0 install card (with one-click Install Groma, copyable command, and Check again) when groma CLI is missing, and a Set up architecture map CTA launching Groma native web setup in Backlog theme when groma/ is not initialized yet
- [x] #5 bun run check, bun run check:types, focused server and web tests, and bun run build pass
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Generate validated backlog-light.theme.json and backlog-dark.theme.json from Backlog 2.0 source.css hex tokens in src/server/groma-plugin.ts and pass --theme-file when spawning groma web.
2. Add Backlog install-source inference (realpath of process.execPath, process.argv[1], and Bun.which("backlog") for bun, npm, and brew with PATH fallback to bun or npm), plus GET /api/groma/status and writable-only POST /api/groma/install.
3. Always display Architecture in SideNavigation.tsx and WorkspaceNavigation.tsx.
4. Update api.ts, ArchitecturePage.tsx, and all 9 Web UI locales to support the missing-CLI install prompt, the uninitialized Set up architecture map CTA, and live backlog-dark/backlog-light iframe sync.

Tests (authority: user request and AC #1-#4):
- Focused server test covering installer inference (bun, npm, brew fallback), GET /api/groma/status, read-only rejection on POST /api/groma/install, and theme file generation (catches broken 503 state or unsafe install execution).
- Focused web ArchitecturePage test covering missing-CLI install card, uninitialized setup CTA without eager iframe mount, and initialized iframe URL with theme=backlog-dark|backlog-light.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Verified zero TypeScript errors across all 18 BACK-890 files (note: concurrent BACK-889 is actively refactoring task.project in src/cli.ts and src/ui/*), zero Biome errors/warnings across all touched files, clean web bundle build (1112 modules in 85ms), 12/12 passing tests across server-groma-plugin.test.ts, web-groma-architecture.test.tsx, and web-i18n.test.tsx (18,341 assertions across 9 languages), codehygiene review (extracted resolveWorkspaceTaskProjectId and flattened MissingGromaCard action buttons), and live browser verification across dark/light Backlog-themed Groma maps, missing-CLI global install card, and uninitialized Backlog-themed Groma web setup wizard.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Added ephemeral Backlog 2.0 light and dark Groma 0.8 *.theme.json generation passed via groma web --theme-file, live backlog-dark/backlog-light iframe theme sync, always-visible Architecture sidebar navigation, Backlog install-path inference (bun, npm, brew with PATH fallback) powering GET /api/groma/status and loopback-only POST /api/groma/install, and Backlog 2.0 missing-CLI install and uninitialized web-setup onboarding states across all 9 Web UI locales.
<!-- SECTION:FINAL_SUMMARY:END -->
