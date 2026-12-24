---
type: C4 Component
title: App shell
status: stable
groma:
  id: app-shell
  parent: web-ui
  code:
    - scanner: react
      file: src/web/App.tsx
    - scanner: typescript
      file: src/web/App.tsx
      symbol: App
    - scanner: react
      file: src/web/main.tsx
    - scanner: typescript
      file: src/web/main.tsx
    - scanner: react
      file: src/web/components/Layout.tsx
    - scanner: typescript
      file: src/web/components/Layout.tsx
      symbol: Layout
    - scanner: react
      file: src/web/components/SideNavigation.tsx
    - scanner: typescript
      file: src/web/components/SideNavigation.tsx
      symbol: SideNavigation
    - scanner: react
      file: src/web/components/ErrorBoundary.tsx
    - scanner: typescript
      file: src/web/components/ErrorBoundary.tsx
      symbol: ErrorBoundary
    - scanner: react
      file: src/web/components/LoadingSpinner.tsx
    - scanner: typescript
      file: src/web/components/LoadingSpinner.tsx
    - scanner: react
      file: src/web/contexts/ThemeContext.tsx
    - scanner: typescript
      file: src/web/contexts/ThemeContext.tsx
    - scanner: react
      file: src/web/components/ThemeToggle.tsx
    - scanner: typescript
      file: src/web/components/ThemeToggle.tsx
      symbol: ThemeToggle
    - scanner: react
      file: src/web/components/HealthIndicator.tsx
    - scanner: typescript
      file: src/web/components/HealthIndicator.tsx
      symbol: HealthIndicator
    - scanner: react
      file: src/web/components/BranchIndexingIndicator.tsx
    - scanner: typescript
      file: src/web/components/BranchIndexingIndicator.tsx
      symbol: BranchIndexingIndicator
    - scanner: typescript
      file: src/web/utils/reconcile.ts
    - scanner: typescript
      file: src/web/utils/version.ts
      symbol: getWebVersion
    - scanner: react
      file: src/web/components/DuplicateIdWarning.tsx
    - scanner: typescript
      file: src/web/components/DuplicateIdWarning.tsx
      symbol: DuplicateIdWarning
    - scanner: react
      file: src/web/components/DuplicateIdRepairModal.tsx
    - scanner: typescript
      file: src/web/components/DuplicateIdRepairModal.tsx
      symbol: DuplicateIdRepairModal
    - scanner: react
      file: src/web/components/BrowserFrame.tsx
    - scanner: typescript
      file: src/web/components/BrowserFrame.tsx
      symbol: BrowserFrame
    - scanner: react
      file: src/web/components/BrandMark.tsx
    - scanner: typescript
      file: src/web/components/BrandMark.tsx
      symbol: BrandMark
    - scanner: react
      file: src/web/components/PageHeader.tsx
    - scanner: typescript
      file: src/web/components/PageHeader.tsx
    - scanner: typescript
      file: src/web/lib/app-pages.ts
    - scanner: typescript
      file: src/web/hooks/useBrowserConnection.ts
      symbol: useBrowserConnection
    - scanner: react
      file: src/web/contexts/ProjectContext.tsx
    - scanner: typescript
      file: src/web/contexts/ProjectContext.tsx
    - scanner: react
      file: src/web/hooks/useDependencyCleanupNotice.tsx
    - scanner: typescript
      file: src/web/hooks/useDependencyCleanupNotice.tsx
description: Routing, live updates and the frame around every page of the web UI
---

Starts the React app and picks the project or workspace pages from the address. In a project it routes between Overview, Tasks, Milestones, Drafts, Docs, Decisions, Architecture, Statistics and Settings, loads the data and hands it to the pages. It listens on a WebSocket for tasks-updated, milestones-updated and config-updated and refreshes the data in place. The frame holds the sidebar, the page header and the theme switch, and shows a lost connection, branches still being read and duplicate IDs.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/web/App.tsx](../../../../../../src/web/App.tsx) | [src/web/lib/api.ts](../../../../../../src/web/lib/api.ts) | Loads tasks and config | In-process call |
| [src/web/utils/version.ts](../../../../../../src/web/utils/version.ts) | [src/server/index.ts](../../../../../../src/server/index.ts) | Reads the server version | HTTP |
| [src/web/App.tsx](../../../../../../src/web/App.tsx) | [src/web/components/ProjectOverview.tsx](../../../../../../src/web/components/ProjectOverview.tsx) | Shows the Overview page | In-process call |
| [src/web/App.tsx](../../../../../../src/web/App.tsx) | [src/web/components/TasksPage.tsx](../../../../../../src/web/components/TasksPage.tsx) | Shows the Tasks page | In-process call |
| [src/web/App.tsx](../../../../../../src/web/App.tsx) | [src/web/components/TaskSession.tsx](../../../../../../src/web/components/TaskSession.tsx) | Shows the open task | In-process call |
| [src/web/App.tsx](../../../../../../src/web/App.tsx) | [src/web/components/MilestonesPage.tsx](../../../../../../src/web/components/MilestonesPage.tsx) | Shows the Milestones page | In-process call |
| [src/web/App.tsx](../../../../../../src/web/App.tsx) | [src/web/components/DocumentationIndex.tsx](../../../../../../src/web/components/DocumentationIndex.tsx) | Shows docs and decisions | In-process call |
| [src/web/App.tsx](../../../../../../src/web/App.tsx) | [src/web/components/ArchitecturePage.tsx](../../../../../../src/web/components/ArchitecturePage.tsx) | Shows the Architecture page | In-process call |
| [src/web/App.tsx](../../../../../../src/web/App.tsx) | [src/web/components/Statistics.tsx](../../../../../../src/web/components/Statistics.tsx) | Shows the Statistics page | In-process call |
| [src/web/App.tsx](../../../../../../src/web/App.tsx) | [src/web/components/Settings.tsx](../../../../../../src/web/components/Settings.tsx) | Shows the Settings page | In-process call |
| [src/web/App.tsx](../../../../../../src/web/App.tsx) | [src/web/lib/task-links.ts](../../../../../../src/web/lib/task-links.ts) | Reads the open record | In-process call |
| [src/web/main.tsx](../../../../../../src/web/main.tsx) | [src/web/components/WorkspacePage.tsx](../../../../../../src/web/components/WorkspacePage.tsx) | Shows the workspace pages | In-process call |
| [src/web/components/SideNavigation.tsx](../../../../../../src/web/components/SideNavigation.tsx) | [src/web/components/SearchDialog.tsx](../../../../../../src/web/components/SearchDialog.tsx) | Opens the search | In-process call |
| [src/web/components/SideNavigation.tsx](../../../../../../src/web/components/SideNavigation.tsx) | [src/web/components/LanguageSwitcher.tsx](../../../../../../src/web/components/LanguageSwitcher.tsx) | Changes the language | In-process call |

## Derived relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/web/components/BrowserFrame.tsx](../../../../../../src/web/components/BrowserFrame.tsx) | [src/web/components/WorkspacePage.tsx](../../../../../../src/web/components/WorkspacePage.tsx) | Invokes supplied callback: navigation | react |
