---
id: BACK-887
title: Deliver Backlog 2.0 CLI, TUI, and MCP superproject parity
status: Done
assignee: []
created_date: '2026-12-07T21:34:50Z'
updated_date: '2026-12-07T22:06:12Z'
labels: []
dependencies: []
references:
  - src/commands/subproject-read.ts
  - src/cli.ts
  - src/ui/overview-tui.ts
  - src/ui/workspace-records.ts
  - src/ui/unified-view.ts
  - src/ui/board.ts
  - src/mcp/tools/workspace/index.ts
modified_files:
  - src/commands/subproject-read.ts
  - src/core/superproject-queries.ts
  - src/ui/superproject-overview-tui.ts
  - src/ui/superproject-session.ts
  - src/ui/superproject-tui.ts
  - src/ui/components/filter-header.ts
  - src/ui/footer-content.ts
  - src/ui/board.ts
  - src/ui/task-viewer-with-search.ts
  - src/ui/unified-view.ts
  - src/ui/overview-tui.ts
  - src/ui/workspace-records.ts
  - src/ui/root-entry.ts
  - src/cli.ts
  - src/mcp/tools/workspace/aggregated.ts
  - src/mcp/server.ts
  - src/mcp/tools/workspace/index.ts
  - src/test/workspace-list.test.ts
  - src/test/mcp-workspace-records.test.ts
  - src/test/tui-workspace-records-pty.test.ts
ordinal: 467000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
While Backlog 2.0 Web UI supports 3+ level nested superprojects, CLI superproject reads drop pagination/sorting/parent flags and require --in even for unambiguous task IDs, TUI lacks interactive superproject Overview/Tasks/Search/Board and in-TUI repository switching, and MCP lacks single-call cross-subproject task_list and search tools.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 CLI superproject task list supports --max-count, --skip, --sort, -p/--parent, -m/--milestone, --type, --project, and --json --watch with relative treePath prefixes; --in <intermediate> works with subproject commands; unambiguous task view IDs resolve automatically across subprojects; and draft list aggregates across subprojects
- [x] #2 Interactive TUI supports backlog overview (Superproject Overview TUI with Waiting for you, Domain Roll-Ups, and Enter drill-down), interactive backlog task list and backlog search across subprojects, backlog board subproject picker, visible project badge and [R] Repo switcher inside Board/Unified TUI, and updated subproject browse lineage/wording
- [x] #3 MCP superproject server exposes aggregated workspace_task_list and workspace_search tools, rolled-up counts in workspace_list_projects, projectId '.' for root tasks, and clear guidance when targeting intermediate superprojects
- [x] #4 Automated CLI, PTY, and MCP superproject tests, typecheck, Biome check, codehygiene, build, and live tuistory PTY verification pass
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Upgrade src/commands/subproject-read.ts to support --max-count/--skip (with Next command), --sort, -p/--parent, -m/--milestone, --type, --project, --json --watch, relative treePath tags, aggregated superproject draft list, and unambiguous cross-subproject task lookup for read-only task view; update src/cli.ts preSubcommand/preAction so --in <intermediate> works with subproject commands and superproject task view/draft list/overview/board route cleanly.
2. Create src/ui/superproject-tui.ts (<500 lines) providing: (a) interactive Superproject Overview TUI (Waiting for you, 3-level Domain Roll-Ups, active/ready tasks, Enter to jump into a subproject Board/Tasks or record), (b) interactive aggregated Superproject Tasks + Details and Search TUI, and (c) subproject picker popup; add projectBadge header label and [R] Repo switcher to FilterHeader/Board/TaskViewer/UnifiedView; polish src/ui/workspace-records.ts (removing legacy Workspace/em-dash strings and showing 3-level lineage) and fix 1 task pluralization in src/ui/overview-tui.ts.
3. Add src/mcp/tools/workspace/aggregated.ts (<500 lines) registering workspace_task_list and workspace_search, enrich workspace_list_projects with subtree roll-ups, support projectId "." for root superproject tasks, and provide clear error/guidance when calling project-only tools on intermediate superprojects.
4. Fix the 1-line umbrella title in Groma 1.0 TUI (groma3/src/viewers/tui/panes/view.ts), add automated CLI/PTY/MCP tests (detecting dropped CLI flags, unresolved unique task view IDs, missing MCP cross-repo reads, and TUI superproject navigation), run check:types, biome check, codehygiene, bun test, bun run build, and verify every TUI flow live via tuistory.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Implemented shared cross-subproject collectors in src/core/superproject-queries.ts, CLI pagination/sorting/parent/watch/unambiguous-view/draft-list in src/commands/subproject-read.ts and src/cli.ts, interactive Superproject Overview/Tasks/Search/Board Picker + projectBadge + [R] Repo switcher in src/ui/, MCP workspace_task_list + workspace_search + rolled-up workspace_list_projects + projectId '.' + intermediate superproject guidance in src/mcp/tools/workspace/, and Groma 1.0 TUI multi-system umbrella title in groma3/src/viewers/tui/panes/view.ts. Verified with check:types, Biome, codehygiene, 25 automated CLI/MCP/PTY/Web tests, Groma full check suite (971 pass), live MCP stdio, and live tuistory PTY sessions.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Delivered full Backlog 2.0 superproject parity across CLI, interactive TUI, and MCP (plus the Groma 1.0 TUI supergraph umbrella header title), preserving strictly downward-only parent-to-child composition and passing automated CLI/PTY/MCP tests, typecheck, Biome, codehygiene, binary build, and live tuistory PTY walkthroughs.
<!-- SECTION:FINAL_SUMMARY:END -->
