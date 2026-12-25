---
id: BACK-888
title: >-
  Unify Backlog 2.0 UI library, SelectPopover dropdowns, InitializationScreen,
  Kanban board polish, and onboarding docs
status: Done
assignee:
  - '@antigravity'
created_date: '2026-12-07T21:35:47Z'
updated_date: '2026-12-07T22:08:22Z'
labels:
  - web
  - ui
  - docs
  - onboarding
dependencies: []
modified_files:
  - src/web/components/ui/controls.ts
  - src/web/components/ui/SelectPopover.tsx
  - src/web/components/TaskPageLayout.tsx
  - src/web/components/ActionsMenu.tsx
  - src/web/components/Modal.tsx
  - src/web/components/PropertySelect.tsx
  - src/web/components/DecisionStatus.tsx
  - src/web/components/DecisionReader.tsx
  - src/web/components/DecisionEditor.tsx
  - src/web/components/TaskDetails.tsx
  - src/web/components/LanguageSwitcher.tsx
  - src/web/components/TaskFilterPanel.tsx
  - src/web/components/LabelFilterDropdown.tsx
  - src/web/components/TasksPage.tsx
  - src/web/components/Board.tsx
  - src/web/components/SuperprojectTasksView.tsx
  - src/web/components/DocumentationDetail.tsx
  - src/web/components/MilestonesPage.tsx
  - src/web/components/CleanupModal.tsx
  - src/web/components/DuplicateIdRepairModal.tsx
  - src/web/components/QuestionDecision.tsx
  - src/web/components/HealthIndicator.tsx
  - src/web/components/SuccessToast.tsx
  - src/web/components/ErrorBoundary.tsx
  - src/cli.ts
  - src/web/App.tsx
  - src/web/contexts/ThemeContext.tsx
  - src/web/components/ThemeToggle.tsx
  - src/web/components/InitializationAdvancedSettings.tsx
  - src/web/components/InitializationScreen.tsx
  - src/web/components/EmptyProjectBanner.tsx
  - src/web/components/ColumnQuickAdd.tsx
  - src/web/components/TaskColumn.tsx
  - src/web/components/BoardLoadingSkeleton.tsx
  - src/web/components/TaskCard.tsx
  - src/web/i18n/locales/en.ts
  - src/web/i18n/locales/es.ts
  - src/web/i18n/locales/fr.ts
  - src/web/i18n/locales/de.ts
  - src/web/i18n/locales/pt-BR.ts
  - src/web/i18n/locales/it.ts
  - src/web/i18n/locales/ja.ts
  - src/web/i18n/locales/zh-CN.ts
  - src/web/i18n/locales/ko.ts
  - README.md
  - ADVANCED-CONFIG.md
  - src/test/react-dom-input.ts
  - src/test/cli-browser-port.test.ts
  - src/test/web-initialization-cursor.test.tsx
  - src/test/web-i18n.test.tsx
  - src/test/web-board-batch-move.test.tsx
  - src/test/web-draft-editing.test.tsx
  - src/test/web-app-open-detail-refresh.test.tsx
  - src/test/web-task-project.test.tsx
  - src/test/web-settings-save.test.tsx
  - src/test/web-document-properties.test.tsx
  - src/test/web-decision-save.test.tsx
  - src/test/web-milestones-page-search.test.tsx
  - src/test/web-task-details-final-summary.test.tsx
  - src/test/web-task-types.test.tsx
  - src/test/web-in-place-refresh.test.tsx
  - src/test/web-task-detail-deeplink.test.tsx
  - src/test/web-workspace-overview.test.tsx
  - src/test/web-task-details-keyboard-shortcuts.test.tsx
  - src/test/web-task-readiness-badge.test.tsx
  - src/test/web-tasks-page.test.tsx
  - src/test/web-task-column-sort.test.tsx
priority: high
type: feature
ordinal: 468000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Create a unified Backlog 2.0 UI primitive layer (buttons, inputs, checkboxes, radio cards, and a shared accessible SelectPopover replacing all 8 native OS <select> menus), redesign InitializationScreen and first-run onboarding (allowing backlog browser in uninitialized directories, streamlined defaults, and a zero-task board empty state), apply uistacks-inspired Kanban column trays and inline quick-add card composer, polish remaining 1.x modals/toasts/banners, and update README.md and ADVANCED-CONFIG.md for Backlog 2.0.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 All 8 native <select> dropdown surfaces across Backlog 2.0 Web use a shared accessible 2.0 SelectPopover component with keyboard navigation, active checkmarks, and viewport-aware placement
- [x] #2 InitializationScreen, Settings, CleanupModal, DuplicateIdRepairModal, QuestionDecision, HealthIndicator, SuccessToast, ErrorBoundary, and Modal follow unified Backlog 2.0 design primitives
- [x] #3 backlog browser launches InitializationScreen in uninitialized directories, Web Init defaults to CLI AGENTS.md with prefilled project name and collapsible advanced settings, and 0-task boards show a concise onboarding empty state
- [x] #4 Kanban board columns use tonal rounded trays with top-aligned column heights, inline quick-add card composer (+ in header and footer), comment count indicator, and Sort by Due Date
- [x] #5 README.md and ADVANCED-CONFIG.md replace obsolete backlog-workspace.yml instructions with Backlog 2.0 subprojects, Waiting for you, Groma Architecture tab, Web Init, and Web UI i18n
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Build src/web/components/ui/ primitives (SelectPopover.tsx and controls.ts exporting shared 2.0 button/field/card tokens) matching ActionsMenu and LabelFilterDropdown styling.
2. Refactor PropertySelect, TaskFilterPanel FilterSelect, LanguageSwitcher, TasksPage quick filter chips, Board batch-move select, SuperprojectTasksView subproject select, DocumentationDetail create-type select, and MilestonesPage reassign select to SelectPopover, and update affected DOM tests.
3. Polish remaining 1.x modals/banners (Settings language row, CleanupModal, DuplicateIdRepairModal, QuestionDecision, HealthIndicator, SuccessToast, ErrorBoundary, Modal close icon).
4. Redesign InitializationScreen to Backlog 2.0 (prefilled folder name from /api/status, CLI AGENTS.md recommended default, collapsible advanced options), allow backlog browser to start on uninitialized directories, and add a zero-task onboarding empty state on TasksPage.
5. Upgrade Board/TaskColumn/TaskCard with uistacks-inspired rounded tonal column trays, inline + Add task card composer per column, Sort by Due Date, and card comment count indicator.
6. Update README.md and ADVANCED-CONFIG.md for Backlog 2.0 and verify check:types, biome check, all web/CLI tests, build, and live browser screenshots.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Verified zero <select> elements remain across src/web/, gated App.tsx useBrowserConnection until isInitialized === true so uninitialized projects make zero /api/config 404 requests, passed bun run check, bun run check:types (707 files), 560 Web/CLI tests across 52 files, codehygiene structural flattening, bun run build, and live browser testing on compiled dist/backlog.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Unified Backlog 2.0 Web UI primitives under src/web/components/ui/ (controls.ts and SelectPopover.tsx), refactored all 8 dropdown surfaces off native OS <select> menus, polished remaining 1.x modals/alerts/toasts, redesigned InitializationScreen as a single Backlog 2.0 setup screen (prefilled folder name, CLI AGENTS.md recommended default, collapsible advanced options), enabled backlog browser startup in uninitialized folders, added EmptyProjectBanner for 0-task projects, upgraded the Kanban board with uistacks-inspired tonal column trays, inline + Add task card composer, Sort by Due Date, and comment badges, and updated README.md and ADVANCED-CONFIG.md for Backlog 2.0.
<!-- SECTION:FINAL_SUMMARY:END -->
