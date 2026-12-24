---
type: C4 Component
title: Flow view
status: stable
groma:
  id: flow-view
  parent: web-ui
  code:
    - scanner: react
      file: src/web/components/TaskFlowView.tsx
    - scanner: typescript
      file: src/web/components/TaskFlowView.tsx
      symbol: TaskFlowView
    - scanner: typescript
      file: src/web/lib/flow-layout.ts
description: Draws open tasks as a graph of dependency steps
---

The Flow layout of the Tasks page and of the workspace's All tasks page. It gets the steps from the shared task flow code, places the cards in columns and draws the links so that separate chains stay apart. Selecting a card highlights the tasks before and after it and shows its details. Tasks without dependencies are listed on their own.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/web/components/TaskFlowView.tsx](../../../../../../src/web/components/TaskFlowView.tsx) | [src/web/components/TaskLink.tsx](../../../../../../src/web/components/TaskLink.tsx) | Opens a task | In-process call |
| [src/web/components/TaskFlowView.tsx](../../../../../../src/web/components/TaskFlowView.tsx) | [src/core/task-flow.ts](../../../../../../src/core/task-flow.ts) | Computes the steps | Shared code |
