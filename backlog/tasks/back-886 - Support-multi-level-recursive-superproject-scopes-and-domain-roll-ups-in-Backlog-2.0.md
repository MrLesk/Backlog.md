---
id: BACK-886
title: >-
  Support multi-level recursive superproject scopes and domain roll-ups in
  Backlog 2.0
status: Done
assignee: []
created_date: '2026-12-07T19:32:13Z'
updated_date: '2026-12-07T20:10:01Z'
labels: []
dependencies: []
references:
  - src/file-system/workspace.ts
  - src/commands/workspace.ts
  - src/server/index.ts
  - src/web/main.tsx
  - src/web/components/WorkspacePage.tsx
  - src/web/components/WorkspaceNavigation.tsx
  - src/web/components/WorkspaceOverview.tsx
  - src/web/components/SuperprojectTasksView.tsx
modified_files:
  - src/file-system/workspace.ts
  - src/utils/subproject-tree.ts
  - src/core/workspace.ts
  - src/commands/workspace.ts
  - src/server/index.ts
  - src/web/lib/api.ts
  - src/web/components/WorkspaceRecords.tsx
  - src/web/lib/task-links.ts
  - src/web/contexts/WorkspaceContext.tsx
  - src/web/main.tsx
  - src/web/components/ArchitecturePage.tsx
  - src/web/components/WorkspaceNavigation.tsx
  - src/web/components/DomainRollupCard.tsx
  - src/web/components/WorkspaceOverview.tsx
  - src/web/components/SuperprojectTasksView.tsx
  - src/web/components/WorkspacePage.tsx
  - src/web/components/SearchDialog.tsx
  - src/test/workspace-list.test.ts
  - src/test/server-workspace-records.test.ts
  - src/test/web-workspace-overview.test.tsx
ordinal: 466000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
In 3+ level nested Backlog 2.0 trees (Backlog of Backlog of Backlog), flattening all leaf repositories to a single level loses intermediate domain hierarchy and renders intermediate superprojects as non-navigable headers or empty leaf projects. Parents should group and navigate downward through arbitrary superproject depth while child projects remain completely unaware of any parent.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 resolveSubprojectTree records downward-only ancestors metadata across 3+ levels without writing to or reading upward from child projects, and backlog subproject list rolls up descendant repository and open-task counts on intermediate superprojects
- [x] #2 Intermediate superprojects are clickable in the Web UI (/projects/<id>, /tasks, /architecture, /documentation, /decisions) and render WorkspacePage scoped to that superproject subtree with downward session breadcrumbs and scoped Groma 1.0 sub-supergraph embedding
- [x] #3 WorkspaceOverview renders direct child superprojects as expandable Domain Roll-Up Cards with descendant repo counts, waiting counts, and aggregated status bars, and shows relative downward path attribution on Waiting for you and All tasks
- [x] #4 All tasks filter supports selecting either an intermediate domain superproject (matching its full subtree) or an individual leaf repository
- [x] #5 3-level workspace CLI, server, and Web UI tests, typecheck, lint, codehygiene, and build pass
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Add downward-only ancestors metadata to WorkspaceProject in src/file-system/workspace.ts and add subtree helper utilities for descendant lookup, relative downward lineage labels, and CLI subproject list roll-ups in src/commands/workspace.ts.
2. Expose /api/record-index and /api/record-events on intermediate superprojects in src/server/index.ts and update ApiClient routeBase in src/web/lib/api.ts so /projects/<superproject>/documentation and /decisions work via WorkspaceRecords without creating task/draft folders.
3. Add scopeId to WorkspaceContext, route intermediate superprojects to scoped WorkspacePage in src/web/main.tsx, fix panel query precedence in overviewTaskProject (src/web/lib/task-links.ts), update ArchitecturePage pin project matching for scoped sub-supergraphs, and add session breadcrumbs + navigable intermediate superproject rows in WorkspaceNavigation.
4. Build hierarchical Domain Roll-Up Cards and relative downward lineage labels in WorkspaceOverview and subtree domain filtering in SuperprojectTasksView.
5. Add 3-level recursive workspace CLI, server record-index, and Web DOM tests (detecting lost 3-level lineage, zeroed intermediate CLI counts, and flattened/unscoped intermediate superproject views), then run check:types, biome check, codehygiene, bun test, bun run build, and live browser verification.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Verified check:types (0 errors across 697 files), biome check . (0 errors across 534 files), codehygiene --check (0 findings across all touched files), 30/30 workspace/server/DOM tests, bun run build, and live 3-level browser walkthrough (acme-platform -> commerce -> checkout -> {shop-fe, shop-be} + identity -> auth-api) on ports 6545-6547 including cold-start task pins on /projects/commerce/architecture.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Delivered Backlog 2.0 N-level recursive superproject scoping and hierarchical Domain Roll-Up Cards with strictly downward-only lineage, CLI subproject list roll-ups, navigable intermediate superproject views (/projects/<id>, /tasks, /architecture, /documentation, /decisions), downward session breadcrumbs, relative path attribution, subtree domain filters, and cold-start Groma 1.0 sub-supergraph SSE pin delivery.
<!-- SECTION:FINAL_SUMMARY:END -->
