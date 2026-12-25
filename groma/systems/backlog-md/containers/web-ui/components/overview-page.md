---
type: C4 Component
title: Overview page
status: stable
groma:
  id: overview-page
  parent: web-ui
  code:
    - scanner: react
      file: src/web/components/ProjectOverview.tsx
    - scanner: typescript
      file: src/web/components/ProjectOverview.tsx
      symbol: ProjectOverview
    - scanner: react
      file: src/web/components/OverviewPrimitives.tsx
    - scanner: typescript
      file: src/web/components/OverviewPrimitives.tsx
    - scanner: react
      file: src/web/components/EmptyProjectBanner.tsx
    - scanner: typescript
      file: src/web/components/EmptyProjectBanner.tsx
      symbol: EmptyProjectBanner
    - scanner: react
      file: src/web/components/WorkspaceOverview.tsx
    - scanner: typescript
      file: src/web/components/WorkspaceOverview.tsx
      symbol: WorkspaceOverview
    - scanner: react
      file: src/web/components/DomainRollupCard.tsx
    - scanner: typescript
      file: src/web/components/DomainRollupCard.tsx
      symbol: DomainRollupCard
description: Start page for one project or a whole workspace
---

Shows what waits for a person first: open questions, proposed decisions and drafts. Below it are the tasks in progress, up next and recently completed. For a workspace it collects the same from every project and adds a card per project with its branch and task counts. The lists come from the shared project overview code. Tasks and proposed decisions open over the page.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/web/components/ProjectOverview.tsx](../../../../../../src/web/components/ProjectOverview.tsx) | [src/web/App.tsx](../../../../../../src/web/App.tsx) | Requests a data refresh | React props |
| [src/web/components/ProjectOverview.tsx](../../../../../../src/web/components/ProjectOverview.tsx) | [src/web/lib/api.ts](../../../../../../src/web/lib/api.ts) | Loads the project's records | In-process call |
| [src/web/components/ProjectOverview.tsx](../../../../../../src/web/components/ProjectOverview.tsx) | [src/web/components/TaskLink.tsx](../../../../../../src/web/components/TaskLink.tsx) | Opens a task | In-process call |
| [src/web/components/ProjectOverview.tsx](../../../../../../src/web/components/ProjectOverview.tsx) | [src/web/components/DecisionReviewDrawer.tsx](../../../../../../src/web/components/DecisionReviewDrawer.tsx) | Opens proposed decisions | In-process call |
| [src/web/components/ProjectOverview.tsx](../../../../../../src/web/components/ProjectOverview.tsx) | [src/web/components/CleanupModal.tsx](../../../../../../src/web/components/CleanupModal.tsx) | Opens the cleanup dialog | In-process call |
| [src/web/components/ProjectOverview.tsx](../../../../../../src/web/components/ProjectOverview.tsx) | [src/core/overview.ts](../../../../../../src/core/overview.ts) | Computes the summary | Shared code |

## Derived relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/web/components/ProjectOverview.tsx](../../../../../../src/web/components/ProjectOverview.tsx) | [src/web/App.tsx](../../../../../../src/web/App.tsx) | Invokes supplied callback: onRefreshData | react |
