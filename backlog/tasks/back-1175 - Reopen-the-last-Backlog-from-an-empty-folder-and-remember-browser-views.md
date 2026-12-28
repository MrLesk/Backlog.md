---
id: BACK-1175
title: Reopen the last Backlog from an empty folder and remember browser views
status: Done
assignee:
  - '@codex'
created_date: '2026-12-28T20:39:28Z'
updated_date: '2026-12-28T20:59:10Z'
field_updated_at:
  content: '2026-12-28T20:59:10.956Z'
  status: '2026-12-28T20:59:10.956Z'
labels: []
dependencies: []
references:
  - https://github.com/MrLesk/Backlog.md/issues/1457
  - src/cli.ts
  - src/web/main.tsx
  - src/server/index.ts
modified_files:
  - src/test/test-preload.ts
  - src/test/cli-root-entry.test.ts
  - src/test/cli-browser-port.test.ts
  - src/ui/preferences.ts
  - src/cli.ts
  - src/ui/app-shell.ts
  - src/ui/components/generic-list.ts
  - src/server/index.ts
  - src/web/lib/workspace.ts
  - src/web/lib/task-filters.ts
  - src/web/lib/view-preferences.ts
  - src/web/main.tsx
  - src/web/lib/task-view.ts
  - src/web/lib/api.ts
  - src/web/components/InitializationScreen.tsx
  - src/web/i18n/locales/en.ts
  - src/web/i18n/locales/es.ts
  - src/web/i18n/locales/it.ts
  - src/web/i18n/locales/de.ts
  - src/web/i18n/locales/fr.ts
  - src/web/i18n/locales/pt-BR.ts
  - src/web/i18n/locales/zh-CN.ts
  - src/web/i18n/locales/ja.ts
  - src/web/i18n/locales/ko.ts
  - src/web/components/SuccessToast.tsx
  - src/web/components/BrowserFrame.tsx
  - src/web/components/SuperprojectTasksView.tsx
  - src/web/components/SideNavigation.tsx
  - src/web/components/WorkspaceNavigation.tsx
  - src/web/components/WorkspaceOverview.tsx
  - src/test/web-tasks-page.test.tsx
  - README.md
  - src/test/web-workspace-overview.test.tsx
  - src/web/components/DraftsList.tsx
  - src/web/components/MilestonesPage.tsx
  - src/test/web-draft-editing.test.tsx
  - src/test/web-task-detail-deeplink.test.tsx
type: feature
ordinal: 709000
workflow_history:
  - at: '2026-12-28T20:39:34Z'
    status: In Progress
  - at: '2026-12-28T20:59:10Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3, 4], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
People who launch Backlog outside a project can choose their last local project or workspace or initialize the current folder. Restore browser views separately for each root without storing personal settings in project files.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Only interactive startup without a detected project or workspace offers the last valid root alongside initialization. Explicit targets, errors, plain output and commands keep their current behavior.
- [x] #2 The terminal and local browser share the last opened root on the machine and briefly show a fading notice after reopening it. Missing roots and unavailable preferences do not block setup.
- [x] #3 Browser launches restore the last page, task layout, lanes and filters separately for each project or workspace. Direct links take precedence.
- [x] #4 Preferences stay local and leave project data unchanged. A remote browser listener cannot reopen a remembered local folder.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Use normal project discovery first and share a local record of successful interactive opens.
2. Add the choice to the terminal entry and browser setup screen, with a temporary notice after reopening.
3. Scope browser view preferences by root. Restore normal page and filter state on launch, preserving direct links.
4. Exercise entry, initialization, navigation and isolation in temporary projects and workspaces, run checks and review.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Verified with a compiled CLI, an interactive terminal and Chromium. Reopening kept the current folder empty. The terminal setup wizard and browser setup each initialized the chosen directory. A missing root and stale setup tabs could not redirect a write. Two projects reused one port without sharing filters, including after reloading an expanded workspace task. Only the local listener offers the previous root.

Type checks, lint, build and the focused suites passed (128 server, CLI and shell tests, 162 browser tests and 12 interactive terminal tests). Simplicity, code hygiene and complexity reviews addressed project names matching routes, archived drafts, search filters and the page beneath an expanded task.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
A bare terminal launch or local browser setup offers the previous valid project or workspace when discovery finds none. Opening it shows a temporary notice. Browser launches restore pages, layouts, lanes and filters per root, while direct links and explicit project choices keep their meaning. Personal preferences remain outside the project.
<!-- SECTION:FINAL_SUMMARY:END -->
