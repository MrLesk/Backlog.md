---
id: BACK-1050
title: Open Backlog search with Cmd/Ctrl+K while the architecture map has focus
status: To Do
assignee: []
created_date: '2026-12-15T22:23:45Z'
labels: []
dependencies: []
references:
  - src/web/components/SideNavigation.tsx
type: enhancement
ordinal: 629000
workflow_history:
  - at: '2026-12-15T22:23:47Z'
    status: To Do
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
On the architecture page the map runs in a frame. After a person clicks the map, Cmd/Ctrl+K never reaches Backlog, so Backlog's search does not open. The map will hand the key to Backlog with a message. Backlog's sidebar owns every way into search, so it must open search when the map asks. Without this, the shortcut shown on the search button works everywhere except the map.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 On the architecture page, Cmd/Ctrl+K pressed while the map has focus opens Backlog's search dialog with the last search text, as usual.
- [ ] #2 The same request from another origin is ignored.
- [ ] #3 Search does not open from the map when the browser cannot search.
- [ ] #4 Cmd/Ctrl+K and the search button work as before on every other page.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 bun run check:types passes when TypeScript touched
- [ ] #2 bun run check . passes when formatting/linting touched
- [ ] #3 bun test (or scoped test) passes
<!-- DOD:END -->
