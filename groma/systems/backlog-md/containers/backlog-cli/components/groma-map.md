---
type: C4 Component
title: Groma map
status: stable
groma:
  id: groma-map
  parent: backlog-cli
  code:
    - scanner: typescript
      file: src/server/groma-plugin.ts
    - scanner: typescript
      file: src/server/groma-themes.ts
    - scanner: typescript
      file: src/types/groma.ts
  technology: groma CLI, HTTP
description: Runs Groma's map viewer for the browser app
---

The Architecture page needs the Groma command line tool. This part finds it, can install it with bun or npm when only this machine can reach the server, and starts `groma web` on a local port when the map is first opened. It passes the page's requests on to that process, gives Groma Backlog's light and dark colors and stops it with the server. Groma asks it for the project's tasks, using a token made for that run, so the map can show which work touches which part.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/server/groma-plugin.ts](../../../../../../src/server/groma-plugin.ts) | [Groma](../../../../../externals/groma.md "groma") | Runs the map viewer | groma CLI, HTTP |
| [src/server/groma-plugin.ts](../../../../../../src/server/groma-plugin.ts) | [src/core/workspace.ts](../../../../../../src/core/workspace.ts) | Loads project tasks | In-process call |
| [src/server/groma-plugin.ts](../../../../../../src/server/groma-plugin.ts) | [src/file-system/watch-project-records.ts](../../../../../../src/file-system/watch-project-records.ts) | Watches for task changes | In-process call |
