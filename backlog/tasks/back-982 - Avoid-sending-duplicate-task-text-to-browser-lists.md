---
id: BACK-982
title: Avoid sending duplicate task text to browser lists
status: Done
assignee:
  - '@codex'
created_date: '2026-12-14T00:19:36Z'
updated_date: '2026-12-14T00:25:43Z'
field_updated_at:
  status: '2026-12-14T00:25:43.224Z'
  content: '2026-12-14T00:25:43.224Z'
labels: []
dependencies: []
references:
  - api-client
  - app-shell
  - src/server/project.ts
modified_files:
  - src/test/server-search-endpoint.test.ts
  - src/utils/browser-task-list.ts
  - src/server/project.ts
  - src/web/lib/api.ts
  - src/web/App.tsx
  - src/test/web-search-dialog.test.tsx
  - src/test/web-task-detail-deeplink.test.tsx
type: chore
ordinal: 561000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Opening Groma in Backlog transfers 6,921,908 bytes per initial search and refresh. The optional raw task body accounts for 3,201,013 bytes even though these views read the parsed fields. Projects on the workspace overview and the completed and archived lists have the same duplication.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The live browser requests task rows without the second copy of their Markdown on search, list and project overview reads. Keep parsed fields, matching, readiness, revision, document bodies and decision bodies intact.
- [x] #2 The ordinary API, individual detail reads, CLI, saved Markdown and static exports keep their existing data. Do not change the in-memory task corpus. Reordering should use the same row shape as refreshing.
- [x] #3 Compare the response sizes and records on Backlog and Groma and exercise browser search, overview and task details.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Measure the live list, search and overview payloads and check which fields the browser consumes.
2. Let the browser opt out of the raw task body for collections. Project at the response boundary after search and readiness, and keep drag updates consistent.
3. Compare the ordinary and slim responses, exercise the browser workflow and run the type, style, test and code quality checks.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
The browser collection test failed before the change because rawContent was still present. It passed after projecting task fields at the response boundary. On both builds of the change, 18 pairs of local responses on Backlog, Groma and Storefront matched after excluding only raw task bodies. The initial search shrank from 6,921,908 to 3,720,895 bytes on Groma and from 1,490,998 to 853,441 on Backlog. The ordinary responses stayed intact on a repeat read.
Chrome retained 323 Groma tasks, exact search and full details. Backlog showed its overview, 755 completed, 54 archived and 166 active tasks. The 78 CLI and server tests, 148 browser tests, type checks, Biome and build passed. Code Hygiene found no issues on the changed lines.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
The live browser requests parsed task fields for search, project overviews and task lists. Drag updates use the same fields. Ordinary API reads, task details, document and decision content, saved files and static exports are unchanged.
<!-- SECTION:FINAL_SUMMARY:END -->
