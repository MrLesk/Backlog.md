---
id: BACK-884
title: >-
  Deliver Backlog 2.0 recursive subprojects, UI upgrades, and Groma architecture
  plugin
status: Done
assignee:
  - '@antigravity'
created_date: '2026-12-07T00:10:14Z'
updated_date: '2026-12-07T01:00:24Z'
labels: []
dependencies: []
references:
  - src/file-system/config-serialization.ts
  - src/utils/find-backlog-root.ts
  - src/file-system/workspace.ts
  - src/server/index.ts
  - src/web/components/WorkspaceOverview.tsx
  - src/web/components/TaskDetails.tsx
modified_files:
  - src/types/index.ts
  - src/file-system/config-serialization.ts
  - src/core/config-migration.ts
  - src/utils/backlog-directory.ts
  - src/file-system/operations.ts
  - src/file-system/workspace-location.ts
  - src/commands/help-schema.ts
  - src/utils/find-backlog-root.ts
  - src/file-system/workspace.ts
  - src/core/workspace.ts
  - src/core/workspace-records.ts
  - src/commands/subproject-read.ts
  - src/commands/workspace.ts
  - src/commands/instructions.ts
  - src/commands/mcp.ts
  - src/ui/root-entry.ts
  - src/ui/workspace-records.ts
  - src/guidelines/cli-instructions/workspace.md
  - src/cli.ts
  - src/server/groma-plugin.ts
  - src/web/lib/workspace.ts
  - src/server/index.ts
  - src/web/components/ArchitecturePage.tsx
  - src/web/components/DecisionReviewDrawer.tsx
  - src/web/components/SuperprojectTasksView.tsx
  - src/web/lib/app-pages.ts
  - src/web/lib/task-links.ts
  - src/web/lib/workspace-overview.ts
  - src/web/contexts/WorkspaceContext.tsx
  - src/web/main.tsx
  - src/web/components/WorkspacePage.tsx
  - src/web/components/WorkspaceNavigation.tsx
  - src/web/components/WorkspaceOverview.tsx
  - src/web/styles/workspace-overview.css
  - src/web/components/PageHeader.tsx
  - src/web/components/SideNavigation.tsx
  - src/web/components/Layout.tsx
  - src/web/components/TasksPage.tsx
  - src/web/components/SubtaskTree.tsx
  - src/web/App.tsx
  - src/web/components/TaskDetails.tsx
  - src/test/server-workspace-overview-live.test.ts
  - src/test/mcp-workspace-records.test.ts
  - src/test/mcp-workspace-root.test.ts
  - src/test/tui-workspace-records-pty.test.ts
  - src/test/cli-browser-port.test.ts
  - src/test/workspace-list.test.ts
  - src/test/workspace-records.test.ts
  - src/test/server-workspace-records.test.ts
ordinal: 464000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Backlog needs recursive multi-repository composition via subprojects in backlog/config.yml (without colliding with monorepo task project tags), foreign-repo .git ceiling discovery and side-effect-free reads, --in <subproject> CLI targeting, a redesigned Overview and actionable Waiting for you triage experience, progressive Task Side Panel and header progress bars, and an embedded Groma architecture map plugin with live task pin slide-overs.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 backlog/config.yml and backlog.config.yml support recursive subprojects relative path lists with cycle/diamond safety and upward .git boundary stops
- [x] #2 CLI supports --in <subproject>, backlog subproject list/add/remove, recursive read commands, doc create -c/--content, and side-effect-free reads
- [x] #3 Web UI renders recursive subproject navigation, relative paths, global urgency-sorted Waiting for you with inline decision review, aggregated superproject Tasks, header completion bars, and progressive non-dimming desktop Task Side Panel
- [x] #4 Web UI embeds Groma architecture under /architecture and /projects/<key>/architecture via same-origin reverse proxy and live loopback work bridge opening Backlog task panels on pin clicks
- [x] #5 Typechecking, linting, build, and workspace tests pass
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Add subprojects?: string[] to BacklogConfig, config parser/serializer, and root config detector; add upward .git boundary stop in findBacklogRoot; rewrite workspace.ts for recursive subproject DAG resolution with cycle/diamond deduplication and relative/domain metadata; unify WorkspaceRecords with superproject Core.
2. Replace --workspace-project/--workspace-file with --in <subproject>, add backlog subproject list/add/remove (keeping workspace alias), add doc create -c/--content, make read commands side-effect-free, and aggregate superproject read commands.
3. Fix dev-mode asset bundling in BacklogServer, serve superproject root overview/records alongside recursive descendant BrowserProjects, and add src/server/groma-plugin.ts (/plugins/groma reverse proxy + /api/internal/groma-work loopback SSE/HTTP bridge).
4. Upgrade Web UI: /architecture and /projects/<key>/architecture embedded Groma view with task pin slide-overs and theme sync, recursive sidebar + 8 distinct project colors, Overview relative paths + domain grouping + global urgency-sorted Waiting for you + DecisionReviewDrawer, SuperprojectTasksView, header completion progress bar + quick filter pills, and progressive non-dimming desktop TaskDetails.
5. Update workspace/server tests, run bun run check:types, bun run check, codehygiene, bun test on touched flows, and bun run build.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Verified check:types (0 errors across 682 files), biome check (0 errors across 523 files), codehygiene --check (0 findings), bun run build, 75/75 workspace/CLI/MCP/server tests, 118/118 serial DOM tests, and live browser walkthrough across 2-level acme-platform (Overview, DecisionReviewDrawer, All tasks, embedded /architecture Groma C4 map opening live FE-1 TaskDetails panel on pin click) and single-repo shop-fe.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Delivered Backlog 2.0 recursive subprojects in backlog/config.yml and backlog.config.yml, upward .git//Users/alex boundary stops, --in <subproject> and subproject list/add/remove CLI commands, side-effect-free reads, doc create -c, Overview 2.0 with domain grouping, relative paths, urgency-sorted Waiting for you and DecisionReviewDrawer, aggregated All tasks, header progress bars and quick filter pills, progressive non-dimming Task Side Panel, and same-origin embedded Groma /architecture plugin with live loopback work bridge.
<!-- SECTION:FINAL_SUMMARY:END -->
