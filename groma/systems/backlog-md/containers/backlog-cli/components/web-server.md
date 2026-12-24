---
type: C4 Component
title: Web server
status: stable
groma:
  id: web-server
  parent: backlog-cli
  code:
    - scanner: typescript
      file: src/server/index.ts
    - scanner: typescript
      file: src/utils/browser-launch.ts
    - scanner: typescript
      file: src/utils/browser-loading-state.ts
    - scanner: typescript
      file: src/server/project.ts
    - scanner: typescript
      file: src/server/record-events.ts
      symbol: workspaceRecordEvents
    - scanner: typescript
      file: src/server/record-responses.ts
    - scanner: typescript
      file: src/server/record-routes.ts
    - scanner: typescript
      file: src/server/task-rows.ts
    - scanner: typescript
      file: src/utils/browser-host.ts
  technology: Bun.serve, HTTP, WebSocket
description: Local HTTP and WebSocket server behind backlog browser
---

Started by `backlog browser`. It listens on 127.0.0.1, port 6420 by default. Another host can be set, and then it warns that anyone who can reach the server can change the project. It serves the bundled web app and a JSON API for tasks, drafts, docs, decisions, milestones, config, search, statistics, attachments and project setup. In a workspace every project has its own Core, API path and live connection. When a project's data changes, it sends tasks-updated, milestones-updated or config-updated over WebSocket so open pages refresh.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/server/index.ts](../../../../../../src/server/index.ts) | [src/web/main.tsx](../../../../../../src/web/main.tsx) | Serves the app bundle | HTTP |
| [src/server/index.ts](../../../../../../src/server/index.ts) | [src/web/App.tsx](../../../../../../src/web/App.tsx) | Pushes change notices | WebSocket |
| [src/server/project.ts](../../../../../../src/server/project.ts) | [src/core/milestones.ts](../../../../../../src/core/milestones.ts) | Renames and removes milestones | In-process call |
| [src/server/project.ts](../../../../../../src/server/project.ts) | [src/core/backlog.ts](../../../../../../src/core/backlog.ts) | Reads and changes tasks | In-process call |
| [src/server/project.ts](../../../../../../src/server/project.ts) | [src/core/content-store.ts](../../../../../../src/core/content-store.ts) | Reads the snapshot | In-process call |
| [src/server/project.ts](../../../../../../src/server/project.ts) | [src/core/project-list-queries.ts](../../../../../../src/core/project-list-queries.ts) | Searches content | In-process call |
| [src/server/project.ts](../../../../../../src/server/project.ts) | [src/core/statistics-loader.ts](../../../../../../src/core/statistics-loader.ts) | Computes statistics | In-process call |
| [src/server/project.ts](../../../../../../src/server/project.ts) | [src/core/task-detail.ts](../../../../../../src/core/task-detail.ts) | Builds task details | In-process call |
| [src/server/index.ts](../../../../../../src/server/index.ts) | [src/core/workspace-watch.ts](../../../../../../src/core/workspace-watch.ts) | Watches workspace projects | In-process call |
| [src/server/index.ts](../../../../../../src/server/index.ts) | [src/file-system/workspace.ts](../../../../../../src/file-system/workspace.ts) | Finds workspace projects | In-process call |
| [src/server/index.ts](../../../../../../src/server/index.ts) | [src/core/superproject-queries.ts](../../../../../../src/core/superproject-queries.ts) | Lists workspace records | In-process call |
| [src/server/index.ts](../../../../../../src/server/index.ts) | [src/core/workspace-records.ts](../../../../../../src/core/workspace-records.ts) | Moves records between projects | In-process call |
| [src/server/index.ts](../../../../../../src/server/index.ts) | [src/server/groma-plugin.ts](../../../../../../src/server/groma-plugin.ts) | Serves the Groma map | In-process call |
| [src/server/index.ts](../../../../../../src/server/index.ts) | [src/ui/startup.ts](../../../../../../src/ui/startup.ts) | Refreshes instruction files | In-process call |
| [src/server/project.ts](../../../../../../src/server/project.ts) | [src/core/init.ts](../../../../../../src/core/init.ts) | Initializes projects | In-process call |
| [src/server/project.ts](../../../../../../src/server/project.ts) | [src/core/config-schema.ts](../../../../../../src/core/config-schema.ts) | Checks setting changes | In-process call |
| [src/server/project.ts](../../../../../../src/server/project.ts) | [src/core/task-lifecycle.ts](../../../../../../src/core/task-lifecycle.ts) | Checks task changes | In-process call |
| [src/server/project.ts](../../../../../../src/server/project.ts) | [src/core/groma-references.ts](../../../../../../src/core/groma-references.ts) | Classifies task references | In-process call |
| [src/server/project.ts](../../../../../../src/server/project.ts) | [src/web/contexts/WorkspaceContext.tsx](../../../../../../src/web/contexts/WorkspaceContext.tsx) | Pushes project changes | WebSocket |
