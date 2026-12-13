---
id: BACK-964
title: Switch between shared docs and decisions without reloading the workspace
status: Done
assignee:
  - '@codex'
created_date: '2026-12-13T17:52:33Z'
updated_date: '2026-12-13T17:55:52Z'
field_updated_at:
  status: '2026-12-13T17:55:52.914Z'
  content: '2026-12-13T17:55:52.914Z'
labels: []
dependencies: []
references:
  - src/web/components/WorkspaceNavigation.tsx
  - src/web/components/WorkspaceRecords.tsx
modified_files:
  - src/test/web-records-2-0.test.tsx
  - src/web/components/WorkspaceNavigation.tsx
  - src/web/components/MarkdownEditor.tsx
type: bug
ordinal: 544000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The sidebar sends the browser to a new document when switching between Shared docs and Shared decisions. This reloads the same workspace data and loses sidebar state, even though both pages use one router and record index.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Switching between shared documents and decisions within the workspace or a nested superproject updates the address, page and active sidebar link in place.
- [x] #2 Keep browser history, modified clicks, direct links and navigation across different project scopes working.
- [x] #3 Switching away from unsaved Markdown still asks before discarding it. Canceling keeps the editor intact.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Cover sidebar navigation through the mounted shared records router, including the existing protection for unsaved Markdown.
2. Share one link implementation for root and scoped lists. Use the router only for records served by the current workspace or superproject. Preserve full URLs for other scopes and new tabs.
3. Test root and nested navigation, back and forward, unsaved edits and mobile behavior in the playground. Check document and record requests, then run types, Biome, tests and a build.
<!-- SECTION:PLAN:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
The workspace and nested superproject sidebars now use React Router for shared records within the active scope. Switching lists keeps the sidebar, record index and event stream. A local confirmation protects unsaved Markdown because in-app links bypass the browser unload warning. Verified one document load instead of three for a round trip, plus history, scope changes, direct links, mobile navigation, unsaved edits and opening a new tab. Chromium and WebKit checks, all 250 browser DOM tests, types, Biome and build passed.
<!-- SECTION:FINAL_SUMMARY:END -->
