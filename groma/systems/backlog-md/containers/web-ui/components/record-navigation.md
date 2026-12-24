---
type: C4 Component
title: Record navigation
status: stable
groma:
  id: record-navigation
  parent: web-ui
  code:
    - scanner: typescript
      file: src/web/lib/task-links.ts
    - scanner: react
      file: src/web/components/TaskLink.tsx
    - scanner: typescript
      file: src/web/components/TaskLink.tsx
    - scanner: react
      file: src/web/components/TaskRouteNotice.tsx
    - scanner: typescript
      file: src/web/components/TaskRouteNotice.tsx
      symbol: TaskRouteNotice
    - scanner: typescript
      file: src/web/lib/record-panel.ts
    - scanner: react
      file: src/web/components/RecordInspectPanel.tsx
    - scanner: typescript
      file: src/web/components/RecordInspectPanel.tsx
    - scanner: react
      file: src/web/contexts/AddressBarLocationContext.tsx
    - scanner: typescript
      file: src/web/contexts/AddressBarLocationContext.tsx
    - scanner: typescript
      file: src/web/hooks/useLinkExitGuard.ts
      symbol: useLinkExitGuard
    - scanner: typescript
      file: src/web/utils/urlHelpers.ts
description: Opens tasks, documents and decisions in a panel or on their own page
---

Every link to a record in the browser uses the addresses made here. A plain click opens the record in a panel over the current page; a new tab opens its own page. The address names the open record, so Back, reload and shared links work, and the page beneath keeps its filters and scroll position. The panel for documents and decisions is here, and the task panel is in task details. Editors use the guard here to ask before a link leaves unsaved edits.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/web/components/RecordInspectPanel.tsx](../../../../../../src/web/components/RecordInspectPanel.tsx) | [src/web/lib/api.ts](../../../../../../src/web/lib/api.ts) | Loads the open record | In-process call |
| [src/web/components/RecordInspectPanel.tsx](../../../../../../src/web/components/RecordInspectPanel.tsx) | [src/web/components/DecisionContent.tsx](../../../../../../src/web/components/DecisionContent.tsx) | Shows the decision | In-process call |
| [src/web/components/RecordInspectPanel.tsx](../../../../../../src/web/components/RecordInspectPanel.tsx) | [src/web/components/MermaidMarkdown.tsx](../../../../../../src/web/components/MermaidMarkdown.tsx) | Renders the document | In-process call |
| [src/web/components/RecordInspectPanel.tsx](../../../../../../src/web/components/RecordInspectPanel.tsx) | [src/web/components/ui/Drawer.tsx](../../../../../../src/web/components/ui/Drawer.tsx) | Opens the side panel | In-process call |
