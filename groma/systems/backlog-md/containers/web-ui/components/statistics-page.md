---
type: C4 Component
title: Statistics page
status: stable
groma:
  id: statistics-page
  parent: web-ui
  code:
    - scanner: react
      file: src/web/components/Statistics.tsx
    - scanner: typescript
      file: src/web/components/Statistics.tsx
      symbol: Statistics
    - scanner: react
      file: src/web/components/StatisticsSections.tsx
    - scanner: typescript
      file: src/web/components/StatisticsSections.tsx
description: Status, delivery, workload and health numbers for a project or workspace
---

Shows the shared statistics for a chosen period in tabs for pulse, delivery, workload and bottlenecks, and for the projects of a workspace. The numbers come from the server's statistics endpoint. Numbers and chart parts link to the task list with the matching filter, and a listed task opens over the page.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/web/components/Statistics.tsx](../../../../../../src/web/components/Statistics.tsx) | [src/web/lib/api.ts](../../../../../../src/web/lib/api.ts) | Loads statistics | In-process call |
| [src/web/components/Statistics.tsx](../../../../../../src/web/components/Statistics.tsx) | [src/web/components/TaskLink.tsx](../../../../../../src/web/components/TaskLink.tsx) | Opens a listed task | In-process call |
| [src/web/components/Statistics.tsx](../../../../../../src/web/components/Statistics.tsx) | [src/web/components/charts/index.ts](../../../../../../src/web/components/charts/index.ts) | Draws the charts | In-process call |
