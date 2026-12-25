---
type: C4 Component
title: Architecture page
status: stable
groma:
  id: architecture-page
  parent: web-ui
  code:
    - scanner: react
      file: src/web/components/ArchitecturePage.tsx
    - scanner: typescript
      file: src/web/components/ArchitecturePage.tsx
      symbol: ArchitecturePage
    - scanner: typescript
      file: src/web/lib/groma-links.ts
  technology: iframe
description: Shows the project's Groma map inside the web UI
---

Embeds Groma's map viewer in the app and keeps its light or dark theme in step. A link from a task opens the map on one part or flow, and a task opened from the map appears beside it. When Groma is missing, the page explains how to install it or installs it on request; when the project has no map yet, it says how to start one.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/web/components/ArchitecturePage.tsx](../../../../../../src/web/components/ArchitecturePage.tsx) | [src/server/groma-plugin.ts](../../../../../../src/server/groma-plugin.ts) | Embeds the map viewer | iframe |
| [src/web/components/ArchitecturePage.tsx](../../../../../../src/web/components/ArchitecturePage.tsx) | [src/web/lib/api.ts](../../../../../../src/web/lib/api.ts) | Checks for Groma | In-process call |
| [src/web/components/ArchitecturePage.tsx](../../../../../../src/web/components/ArchitecturePage.tsx) | [src/web/lib/task-links.ts](../../../../../../src/web/lib/task-links.ts) | Opens tasks from the map | In-process call |
