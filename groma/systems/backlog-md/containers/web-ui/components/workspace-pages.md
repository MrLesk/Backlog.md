---
type: C4 Component
title: Workspace pages
status: stable
groma:
  id: workspace-pages
  parent: web-ui
  code:
    - scanner: react
      file: src/web/components/WorkspacePage.tsx
    - scanner: typescript
      file: src/web/components/WorkspacePage.tsx
      symbol: WorkspacePage
    - scanner: react
      file: src/web/components/WorkspaceNavigation.tsx
    - scanner: typescript
      file: src/web/components/WorkspaceNavigation.tsx
      symbol: WorkspaceNavigation
    - scanner: react
      file: src/web/contexts/WorkspaceContext.tsx
    - scanner: typescript
      file: src/web/contexts/WorkspaceContext.tsx
    - scanner: react
      file: src/web/components/WorkspaceRecords.tsx
    - scanner: typescript
      file: src/web/components/WorkspaceRecords.tsx
      symbol: WorkspaceRecords
    - scanner: react
      file: src/web/components/SuperprojectTasksView.tsx
    - scanner: typescript
      file: src/web/components/SuperprojectTasksView.tsx
      symbol: SuperprojectTasksView
    - scanner: react
      file: src/web/components/WorkspaceBoard.tsx
    - scanner: typescript
      file: src/web/components/WorkspaceBoard.tsx
      symbol: WorkspaceBoard
    - scanner: typescript
      file: src/web/lib/workspace.ts
    - scanner: typescript
      file: src/web/lib/workspace-overview.ts
    - scanner: react
      file: src/web/components/WorkspaceMilestones.tsx
    - scanner: typescript
      file: src/web/components/WorkspaceMilestones.tsx
      symbol: WorkspaceMilestones
description: Pages that show all projects of a workspace together
---

When the server runs at a workspace root, the browser opens these pages first. They keep the list of projects current, hold a live connection for each project and show the project tree in the sidebar. All tasks shows the tasks of every project as a list, a read-only board or a flow. The documents and decisions of the workspace itself have their pages here too. A task opens in its own project. A project that has projects of its own gets the same pages.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/web/components/WorkspacePage.tsx](../../../../../../src/web/components/WorkspacePage.tsx) | [src/web/components/WorkspaceOverview.tsx](../../../../../../src/web/components/WorkspaceOverview.tsx) | Shows the workspace Overview | In-process call |
| [src/web/components/SuperprojectTasksView.tsx](../../../../../../src/web/components/SuperprojectTasksView.tsx) | [src/web/components/TaskFlowView.tsx](../../../../../../src/web/components/TaskFlowView.tsx) | Shows the Flow layout | In-process call |
| [src/web/components/WorkspaceRecords.tsx](../../../../../../src/web/components/WorkspaceRecords.tsx) | [src/web/components/DocumentationIndex.tsx](../../../../../../src/web/components/DocumentationIndex.tsx) | Shows workspace documents | In-process call |
| [src/web/components/WorkspaceRecords.tsx](../../../../../../src/web/components/WorkspaceRecords.tsx) | [src/web/lib/api.ts](../../../../../../src/web/lib/api.ts) | Loads workspace records | In-process call |
