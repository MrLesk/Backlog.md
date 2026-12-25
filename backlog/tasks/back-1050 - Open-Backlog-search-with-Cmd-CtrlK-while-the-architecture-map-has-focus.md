---
id: BACK-1050
title: Open Backlog search with Cmd/Ctrl+K while the architecture map has focus
status: Done
assignee:
  - '@codex'
created_date: '2026-12-15T22:23:45Z'
updated_date: '2026-12-16T07:32:58Z'
field_updated_at:
  status: '2026-12-16T07:32:58.163Z'
  assignee: '2026-12-16T07:32:29.864Z'
  content: '2026-12-16T07:32:58.163Z'
labels: []
dependencies: []
references:
  - src/web/components/SideNavigation.tsx
modified_files:
  - src/test/web-groma-architecture.test.tsx
  - src/web/contexts/BrowserAccessContext.tsx
  - src/web/components/ArchitecturePage.tsx
  - src/web/components/SideNavigation.tsx
type: enhancement
ordinal: 629000
workflow_history:
  - at: '2026-12-15T22:23:47Z'
    status: To Do
  - at: '2026-12-16T07:32:29Z'
    from: To Do
    status: In Progress
  - at: '2026-12-16T07:32:58Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3, 4, 5], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
On the architecture page the map runs in a frame. After a person clicks the map, Cmd/Ctrl+K never reaches Backlog, so Backlog's search does not open. The map will hand the key to Backlog with a message. Backlog's sidebar owns every way into search, so it must open search when the map asks. Without this, the shortcut shown on the search button works everywhere except the map.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 On the architecture page, Cmd/Ctrl+K pressed while the map has focus opens Backlog's search dialog with the last search text, as usual.
- [x] #2 The same request from another origin is ignored.
- [x] #3 Search does not open from the map when the browser cannot search.
- [x] #4 Cmd/Ctrl+K and the search button work as before on every other page.
- [x] #5 The architecture page's frame address adds search=backlog next to embed and theme, so a Groma map hands Cmd/Ctrl+K to Backlog only when this Backlog listens for it; a map without that parameter keeps its own search.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Use the same search capability for the map URL and navigation. Accept the shortcut only from the same-origin map frame and reopen the existing search dialog.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Groma side: TASK-743 (MrLesk/groma.md). The map sends { gromaOpenSearch: true } to Backlog's origin on Cmd+K or Ctrl+K, only when its address has both embed=backlog and search=backlog. The contract is documented in Groma's docs/viewers/web/index.md under 'Backlog's search'. Backlog builds the frame address in src/web/components/ArchitecturePage.tsx.

The map advertises the shortcut only when search is available. The same-origin frame can trigger the existing dialog and keep its last query. A foreign origin is ignored. The new check failed before the change. Types, Biome, 64 map and route tests pass.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
The map advertises the shortcut only when search is available. The same-origin frame can trigger the existing dialog and keep its last query. A foreign origin is ignored. The new check failed before the change. Types, Biome, 64 map and route tests pass.
<!-- SECTION:FINAL_SUMMARY:END -->
