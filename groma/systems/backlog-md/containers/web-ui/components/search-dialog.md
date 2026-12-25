---
type: C4 Component
title: Search dialog
status: stable
groma:
  id: search-dialog
  parent: web-ui
  code:
    - scanner: react
      file: src/web/components/SearchDialog.tsx
    - scanner: typescript
      file: src/web/components/SearchDialog.tsx
    - scanner: typescript
      file: src/web/hooks/useProjectSearches.ts
    - scanner: typescript
      file: src/web/utils/search-command-query.ts
description: Search over tasks, documents and decisions, opened with Ctrl or Cmd+K
---

Opens over any page from the sidebar or the keyboard. It sends the text to the server's search, groups the best matches by kind and opens the chosen record. Filters can be typed, such as `status:Done` or `type:decision`. In a workspace it asks every project at once and lists the answers by project; a project that could not be searched says why.

## Derived relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/web/components/SearchDialog.tsx](../../../../../../src/web/components/SearchDialog.tsx) | [src/web/components/SideNavigation.tsx](../../../../../../src/web/components/SideNavigation.tsx) | Invokes supplied callback: onClose | react |

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/web/components/SearchDialog.tsx](../../../../../../src/web/components/SearchDialog.tsx) | [src/web/lib/api.ts](../../../../../../src/web/lib/api.ts) | Searches each project | In-process call |
| [src/web/components/SearchDialog.tsx](../../../../../../src/web/components/SearchDialog.tsx) | [src/web/components/TaskLink.tsx](../../../../../../src/web/components/TaskLink.tsx) | Opens the chosen task | In-process call |
