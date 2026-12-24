---
type: C4 Component
title: API client
status: stable
groma:
  id: api-client
  parent: web-ui
  code:
    - scanner: typescript
      file: src/web/lib/api.ts
    - scanner: typescript
      file: src/web/lib/browser-snapshot.ts
    - scanner: react
      file: src/web/contexts/BrowserAccessContext.tsx
    - scanner: typescript
      file: src/web/contexts/BrowserAccessContext.tsx
  technology: fetch, JSON over HTTP
description: Typed client for the local web server's JSON API
---

The one place where the browser calls the server: tasks, search, docs, decisions, milestones, config, statistics, cleanup, duplicate repair and project setup. It turns error responses into typed errors, including identity conflicts the server refuses with HTTP 409, so pages can show a clear message instead of retrying. Pages take the client for their project from a shared context. On an exported site there is no server, and the same context gives them the published snapshot and turns editing off.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/web/lib/api.ts](../../../../../../src/web/lib/api.ts) | [src/server/index.ts](../../../../../../src/server/index.ts) | Calls the JSON API | HTTP |
| [src/web/lib/api.ts](../../../../../../src/web/lib/api.ts) | [src/core/search-service.ts](../../../../../../src/core/search-service.ts) | Searches an exported site | Shared code |
