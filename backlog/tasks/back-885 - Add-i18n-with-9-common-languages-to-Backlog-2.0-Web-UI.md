---
id: BACK-885
title: Add i18n with 9 common languages to Backlog 2.0 Web UI
status: Done
assignee:
  - '@antigravity'
created_date: '2026-12-07T19:01:47Z'
updated_date: '2026-12-07T20:03:04Z'
labels:
  - web
  - i18n
dependencies: []
references:
  - src/web/App.tsx
  - src/web/components/WorkspacePage.tsx
  - src/web/components/SideNavigation.tsx
  - src/web/components/Settings.tsx
  - src/web/components/InitializationScreen.tsx
  - src/web/utils/date-display.ts
priority: high
type: feature
ordinal: 465000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Add zero-dependency, compile-time-verified internationalization (i18n) across Backlog 2.0 Web UI (single project, Superproject Overview/All Tasks/Architecture, static export, and Web InitializationScreen wizard) supporting 9 common languages: English (en), Spanish (es), French (fr), German (de), Portuguese - Brazil (pt-BR), Italian (it), Japanese (ja), Simplified Chinese (zh-CN), and Korean (ko).

Language preference is stored solely in browser localStorage (`backlog-locale`) with browser `navigator.languages` auto-detection and English fallback, never writing to `backlog/config.yml` or touching CLI.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Web UI supports 9 bundled locales (en, es, fr, de, pt-BR, it, ja, zh-CN, ko) with compile-time TypeScript key checking and zero external runtime reads
- [x] #2 Locale preference persists in browser localStorage (with Auto browser detection and English fallback), syncs document.documentElement.lang, and never writes to backlog/config.yml
- [x] #3 Language switcher is accessible in the SideNavigation footer next to ThemeToggle, in the Web UI section of Settings, and on the Web InitializationScreen wizard
- [x] #4 All Backlog 2.0 Web UI chrome, dialogs, empty states, accessibility labels, and relative dates localize cleanly while repository data (workflow statuses, IDs, labels, milestones, priorities, Markdown) remains untouched
- [x] #5 Existing Web DOM tests and new i18n/locale-switching DOM tests pass, and standalone binary compilation bundles all locales
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Create typed zero-dependency i18n module under src/web/i18n/ with canonical English dictionary (en.ts), TranslationKey/TranslateFn types, interpolation and Intl.PluralRules support, and 8 additional locale dictionaries (es, fr, de, pt-BR, it, ja, zh-CN, ko) verified via satisfies.
2. Implement I18nContext (src/web/contexts/I18nContext.tsx) with localStorage (`backlog-locale`) persistence, Auto browser language resolution, <html lang> sync, and default English context fallback so unwrapped components in unit tests render English cleanly.
3. Build LanguageSwitcher (src/web/components/LanguageSwitcher.tsx) and wire it into SideNavigation footer (collapsed and expanded), Settings Web UI section (instant browser preference, separate from config.yml Save), and InitializationScreen (top-right header and Web UI step).
4. Make relative and compact date formatting in src/web/utils/date-display.ts and StoredDate.tsx locale-aware while preserving exact English output (`today`, `yesterday`, `Nd ago`, `Mon D`).
5. Localize UI chrome across Backlog 2.0 Web surfaces (Superproject Overview, DecisionReviewDrawer, SuperprojectTasksView, ArchitecturePage, WorkspaceNavigation, WorkspaceRecords, SideNavigation, SearchDialog, TasksPage, TaskToolbar, TaskFilterPanel, Board/TaskColumn/TaskCard/TaskList, TaskDetails side panel and subcomponents, Docs, Decisions, Milestones, Drafts, Statistics, Settings, InitializationScreen, and system dialogs/notices).
6. Test justification: add src/test/web-i18n.test.tsx covering locale resolution/fallback, localStorage persistence without config writes, LanguageSwitcher across SideNavigation/Settings/InitializationScreen, localized relative dates, and Superproject/Task chrome localization while verifying repository status values remain untouched.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Implemented zero-dependency typed Web UI i18n across 9 languages (en, es, fr, de, pt-BR, it, ja, zh-CN, ko) with localStorage ('backlog-locale') persistence, Auto browser detection, <html lang> sync, and zero CLI or backlog/config.yml changes. Verified with bun run check, bun run check:types, 541 web tests (including 17,654 dictionary/DOM assertions in src/test/web-i18n.test.tsx), codehygiene, bun run build, and live browser testing across the Board, Task Side Panel, Settings, and InitializationScreen wizard.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Added browser-only internationalization (i18n) with 9 bundled languages (en, es, fr, de, pt-BR, it, ja, zh-CN, ko) across Backlog 2.0 Web UI, including Superproject Overview/All Tasks, single-project views, static exports, Settings, and the Web InitializationScreen wizard. Verified type safety, Biome lint/format, 541 Web UI tests, standalone binary build, and live browser switching without modifying backlog/config.yml or CLI.
<!-- SECTION:FINAL_SUMMARY:END -->
