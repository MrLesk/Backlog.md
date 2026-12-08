---
id: BACK-889
title: >-
  Slim Backlog 2.0 to workspace, projects, --project, 3-tab TUI, decision
  demote, and watch
status: Done
assignee: []
created_date: '2026-12-08T15:31:36Z'
updated_date: '2026-12-08T16:47:48Z'
labels: []
dependencies: []
references:
  - src/cli.ts
  - src/commands/workspace.ts
  - src/file-system/workspace.ts
  - src/core/workspace-records.ts
  - src/ui/unified-view.ts
modified_files:
  - src/utils/project-config.ts
  - src/ui/project.ts
  - src/ui/workspace-records.ts
  - src/test/cli-task-project.test.ts
  - src/test/mcp-task-project-filtering.test.ts
  - src/test/server-search-project-filter.test.ts
  - src/test/server-task-project-endpoint.test.ts
  - src/test/task-project-filtering.test.ts
  - src/test/task-project.test.ts
  - src/test/tui-task-project.test.ts
  - src/test/web-task-project.test.tsx
  - src/types/index.ts
  - src/types/task-edit-args.ts
  - src/markdown/parser.ts
  - src/markdown/serializer.ts
  - src/formatters/task-plain-text.ts
  - src/formatters/json-output.ts
  - src/utils/task-edit-builder.ts
  - src/utils/task-search.ts
  - src/utils/backlog-directory.ts
  - src/utils/find-backlog-root.ts
  - src/core/content-store.ts
  - src/core/backlog.ts
  - src/core/config-migration.ts
  - src/file-system/config-serialization.ts
  - src/file-system/operations.ts
  - src/file-system/workspace.ts
  - src/core/workspace.ts
  - src/core/workspace-records.ts
  - src/core/superproject-queries.ts
  - src/mcp/utils/schema-generators.ts
  - src/mcp/tools/tasks/handlers.ts
  - src/mcp/tools/tasks/index.ts
  - src/mcp/tools/workspace/records.ts
  - src/mcp/tools/workspace/aggregated.ts
  - src/mcp/tools/workspace/index.ts
  - src/commands/help-schema.ts
  - src/commands/task-wizard.ts
  - src/completions/data-providers.ts
  - src/completions/helper.ts
  - src/commands/workspace.ts
  - src/commands/subproject-read.ts
  - src/server/project.ts
  - src/web/lib/api.ts
  - src/web/contexts/BrowserAccessContext.tsx
  - src/web/components/TaskTags.tsx
  - src/web/lib/task-filters.ts
  - src/web/components/TaskFilterPanel.tsx
  - src/web/components/TaskCard.tsx
  - src/web/components/TaskColumn.tsx
  - src/web/components/Board.tsx
  - src/web/components/TaskList.tsx
  - src/web/components/DraftsList.tsx
  - src/web/components/TasksPage.tsx
  - src/web/components/TaskDetails.tsx
  - src/web/App.tsx
  - src/ui/components/task-composer.ts
  - src/ui/components/help-popup.ts
  - src/ui/components/filter-header.ts
  - src/ui/footer-content.ts
  - src/ui/board.ts
  - src/ui/task-viewer-with-search.ts
  - src/ui/view-switcher.ts
  - src/ui/unified-view.ts
  - src/ui/superproject-overview-tui.ts
  - src/ui/superproject-session.ts
  - src/ui/superproject-tui.ts
  - src/ui/root-entry.ts
  - src/cli.ts
  - src/ui/superproject-overview-model.ts
  - src/guidelines/cli-instructions/workspace.md
  - src/guidelines/cli-instructions/task-creation.md
  - CLI-INSTRUCTIONS.md
  - ADVANCED-CONFIG.md
  - README.md
  - src/test/tui-acceptance-criteria-progress.test.ts
  - src/test/tui-priority-marker.test.ts
  - src/test/footer-content.test.ts
  - src/test/unified-view-filters.test.ts
  - src/test/task-frontmatter-preservation.test.ts
  - src/test/task-wizard.test.ts
  - src/test/tui-task-composer.test.ts
  - src/test/mcp-tasks.test.ts
  - src/test/task-search-parity.test.ts
  - src/test/web-nested-tasks.test.tsx
  - src/test/web-side-navigation-loading.test.tsx
  - src/test/web-tasks-page.test.tsx
  - src/test/cli-json-output.test.ts
  - src/test/web-i18n.test.tsx
  - src/test/server-workspace-overview-live.test.ts
  - src/test/mcp-workspace-root.test.ts
  - src/test/cli-browser-port.test.ts
  - src/test/server-workspace-records.test.ts
  - src/test/mcp-workspace-records.test.ts
  - src/test/workspace-records.test.ts
  - src/test/workspace-list.test.ts
  - src/test/tui-workspace-records-pty.test.ts
  - src/test/cli-json-watch.test.ts
  - src/mcp/server.ts
  - src/test/cli-guidance.test.ts
  - src/test/offline-mode.test.ts
ordinal: 469000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Remove the legacy BACK-643 per-task project attribute and all pre-release workspace aliases/flags so Backlog 2.0 has one clean vocabulary: projects: in config.yml, backlog workspace add/list/remove with unique project names, --project <project> everywhere, decision promote/demote, a unified 3-tab TUI (Projects, Kanban, Tasks), and task list --watch with both --plain and --json.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 BACK-643 per-task project attribute (project-config.ts, task.project frontmatter/validation, config get projects, and per-task project filters/badges in CLI, TUI, Web, and MCP) is completely removed
- [x] #2 Workspace configuration uses projects: in backlog/config.yml (no subprojects:), enforces unique project names across the workspace tree without auto-suffixing, exposes only backlog workspace add/list/remove (no subproject command, no browse, no --in/--workspace-project/--workspace-file/--file), and uses --project <project> everywhere (before or after subcommands, including task view conflict resolution)
- [x] #3 backlog decision promote <decisionId> --project <project> and backlog decision demote <decisionId> [--project <project>] (plus MCP workspace_decision_demote) move decisions atomically up and down between workspace and project
- [x] #4 Workspace TUI unifies Projects (Home with Waiting for you, nested project roll-ups, and [A] Add / [X] Remove project), Kanban, and Tasks under [Tab] switching
- [x] #5 backlog task list --watch works with both --plain and --json (including --needs-feedback) in single-project and workspace modes, and automated CLI/PTY/MCP/Web tests, typecheck, Biome, codehygiene, and live tuistory verification pass
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Remove BACK-643 task.project attribute (src/utils/project-config.ts, types, parser/serializer, ContentStore/SearchService/Core filters, MCP schemas, CLI --project task-tag option, TUI filter/badge/composer, Web UI filter/badge/select, and obsolete BACK-643 tests).
2. Switch workspace config key from subprojects: to projects: in backlog/config.yml, enforce unique project IDs/names across the workspace tree without silent suffixing, trim workspace CLI to backlog workspace add/list/remove (deleting subproject, browse, src/ui/workspace-records.ts, --in, --workspace-project, --workspace-file, --file), and route --project <project> uniformly across CLI and task view/list/search/board.
3. Add atomic demoteWorkspaceDecision (CLI decision demote + MCP workspace_decision_demote), update decision promote to --project <project>, and support task list --watch with both --plain and --json (single-project and workspace).
4. Extend ViewSwitcher and runUnifiedView with the 3-tab workspace cycle (Projects <-> Kanban <-> Tasks) where Projects Home displays Waiting for you, nested project roll-ups, and [A] Add / [X] Remove project.
5. Update guidelines, docs, and tests, run check:types, Biome, codehygiene, bun test, and bun run build, and verify live via tuistory (leaving Groma's --in intact because groma add/edit already use --project <path> for external groma.project links).
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Removed BACK-643 per-task project attribute across CLI, TUI, Web, HTTP server, and MCP; consolidated Backlog 2.0 workspace configuration onto projects: in config.yml with recursive unique project ID/name enforcement; trimmed CLI to backlog workspace add/list/remove and global --project <project> (accepted before or after subcommands); added backlog decision demote and MCP workspace_decision_demote; built the 3-tab workspace TUI (Projects <-> Kanban <-> Tasks) with Waiting for you and [A] Add / [X] Remove project; enabled backlog task list --watch for both --plain and --json. Verified with bun run check (533 files, 0 errors), bun run check:types (700 files, 0 errors), codehygiene (0 findings), bun test, bun run build, and live tuistory 3-tab PTY walkthrough.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Slimmed Backlog 2.0 to one zero-legacy workspace model: removed BACK-643 per-task project tagging across core/CLI/TUI/Web/MCP, unified workspace config on projects: with unique project names across nested workspaces, trimmed workspace commands to backlog workspace add/list/remove with --project <project> everywhere, added decision demote (CLI + MCP workspace_decision_demote), unified backlog board/overview into a 3-tab TUI (Projects, Kanban, Tasks), and enabled task list --watch with both --plain and --json.
<!-- SECTION:FINAL_SUMMARY:END -->
