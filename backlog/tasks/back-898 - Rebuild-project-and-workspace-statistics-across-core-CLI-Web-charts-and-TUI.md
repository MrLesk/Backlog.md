---
id: BACK-898
title: Rebuild project and workspace statistics across core, CLI, Web charts, and TUI
status: Done
assignee:
  - '@antigravity'
created_date: '2026-12-08T20:10:03Z'
updated_date: '2026-12-08T21:08:22Z'
labels: []
dependencies: []
references:
  - src/core/statistics.ts
  - src/cli.ts
  - src/formatters/json-output.ts
  - src/server/index.ts
  - src/server/project.ts
  - src/web/components/Statistics.tsx
  - src/web/components/WorkspaceNavigation.tsx
  - src/web/components/WorkspacePage.tsx
  - src/ui/overview-tui.ts
  - src/ui/unified-view.ts
modified_files:
  - package.json
  - bun.lock
  - patches/neo-neo-bblessed@1.0.11.patch
  - src/types/neo-neo-bblessed.d.ts
  - src/core/statistics.ts
  - src/core/statistics-loader.ts
  - src/test/statistics.test.ts
  - src/formatters/statistics-plain-text.ts
  - src/formatters/json-output.ts
  - src/commands/statistics.ts
  - src/ui/statistics-tui.ts
  - src/cli.ts
  - src/ui/root-entry.ts
  - src/server/project.ts
  - src/server/index.ts
  - src/web/lib/api.ts
  - src/web/components/charts/scales.ts
  - src/web/components/charts/treemap-layout.ts
  - src/web/components/charts/Sparkline.tsx
  - src/web/components/charts/GaugeRing.tsx
  - src/web/components/charts/StackedBar.tsx
  - src/web/components/charts/TrendComboChart.tsx
  - src/web/components/charts/ActivityHeatmap.tsx
  - src/web/components/charts/DonutChart.tsx
  - src/web/components/charts/HistogramChart.tsx
  - src/web/components/charts/StackedMatrixChart.tsx
  - src/web/components/charts/TreemapChart.tsx
  - src/web/components/charts/index.ts
  - src/web/i18n/locales/en.ts
  - src/web/i18n/locales/de.ts
  - src/web/i18n/locales/es.ts
  - src/web/i18n/locales/fr.ts
  - src/web/i18n/locales/it.ts
  - src/web/i18n/locales/ja.ts
  - src/web/i18n/locales/ko.ts
  - src/web/i18n/locales/pt-BR.ts
  - src/web/i18n/locales/zh-CN.ts
  - src/web/components/StatisticsSections.tsx
  - src/web/components/Statistics.tsx
  - src/web/main.tsx
  - src/web/components/WorkspacePage.tsx
  - src/web/components/WorkspaceNavigation.tsx
  - src/ui/superproject-overview-tui.ts
  - src/ui/superproject-session.ts
  - src/ui/footer-content.ts
  - src/ui/board.ts
  - src/ui/unified-view.ts
  - src/test/cli-and-workspace-statistics.test.ts
  - src/test/web-statistics-studio.test.tsx
  - src/test/tui-statistics.test.ts
priority: high
type: feature
ordinal: 478000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Current 1.x statistics only inspect a single flat task list, silently truncate stale and blocked counts at five items, conflate completed lead time with active open task age, lack any CLI --plain or --json query path, and have no understanding of Backlog 2.0 nested workspaces, Core Loop readiness, dependency unblockers, human review bottlenecks, or velocity trends. Humans and AI agents need one unified core statistics engine for both single projects and recursive workspaces that drives scriptable CLI output, a full visual Web analytics studio with reusable internal charts, and rich TUI visualizations powered by upgraded neo-neo-bblessed chart widgets.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Unified statistics core in src/core/statistics.ts computes deterministic single-project and recursive workspace snapshots covering pipeline stages, human waiting bottlenecks and transitive blocked impact, weekly throughput and daily activity series, separated lead time vs active WIP vs backlog age distributions, transitive dependency unblockers, multi-dimensional breakdowns (status, priority, status-by-priority, type, assignee, label, milestone, epic), Core Loop rigor and modifiedFiles collisions/hotspots, document and decision record counts, and recursive workspace portfolio archetypes
- [x] #2 CLI exposes backlog statistics (alias stats) supporting --plain, versioned --json (schemaVersion 1, kind statistics), --project <project> scoping in workspaces, and --days <window>, while keeping backlog overview intact as the standalone homepage entry
- [x] #3 Server and static browser export serve unified statistics for single projects (/api/statistics), workspace root (/workspace/api/statistics), and scoped workspace subtrees or projects (/projects/:id/api/statistics) with client-side browserSnapshot parity
- [x] #4 Web UI ships a reusable internal SVG/CSS chart library under src/web/components/charts/ (scales, treemap layout, sparkline, gauge ring, stacked bar, trend combo chart, activity heatmap, donut chart, histogram, horizontal and stacked matrix bars, treemap) and a tabbed interactive Statistics studio for single projects, workspace root (/statistics), and nested workspace scopes (/projects/:id/statistics) with i18n keys
- [x] #5 neo-neo-bblessed is upgraded with native terminal visualization widgets (braille canvas, sparkline, bar chart, stacked bar, line chart, gauge, donut, heatmap, and tag-aware data grid) and integrated into Backlog.md TUI statistics (reachable via backlog statistics in a TTY and as a [S] sub-view from the unified TUI)
- [x] #6 Automated tests cover core single-project and multi-level workspace statistics, CLI --plain and --json modes, server endpoints, Web charts and Statistics routes, and TUI rendering, and check:types, biome check, codehygiene, bun test, and bun run build all pass
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Upgrade neo-neo-blessed (on branch no-node-pty from v1.0.11) to export all existing widgets and add a native, strict-TypeScript terminal data-visualization suite: BrailleCanvas, Sparkline, BarChart (horizontal 1/8th-block & vertical), StackedBar, LineChart (multi-series Braille line/area), Gauge (smooth bar & radial Braille arc), Donut (Braille ring + legend), Heatmap (2D block/calendar matrix), and DataGrid (tag-aware, unicode-width-aware selectable analytics table), verified with Vitest and tsup.
2. Integrate the upgraded neo-neo-bblessed build and TypeScript declarations into Backlog.md via bun patch (patches/neo-neo-bblessed@1.0.11.patch) and src/types/neo-neo-bblessed.d.ts so local builds, tests, CI, and Nix work reproducibly.
3. Rebuild src/core/statistics.ts with pure, deterministic single-project (computeProjectStatistics) and recursive workspace (computeWorkspaceStatistics) engines plus loader helpers in core/workspace covering pipeline stages, human waiting bottlenecks and downstream blocked impact, weekly throughput and daily activity series, separated lead time vs active WIP vs backlog age distributions, transitive dependency unblockers, multi-dimensional breakdowns, Core Loop rigor, modifiedFiles collisions/hotspots, document/decision records, and workspace portfolio archetypes.
4. Add canonical CLI command backlog statistics (alias stats) with --plain, versioned --json (schemaVersion 1, kind statistics), --project <project>, and --days <window>, leaving backlog overview as the homepage.
5. Upgrade server endpoints (/api/statistics, /workspace/api/statistics, /projects/:id/api/statistics) and browserSnapshot client-side statistics parity in src/web/lib/api.ts.
6. Build the reusable internal Web SVG/CSS chart library under src/web/components/charts/ and rebuild Statistics.tsx into an interactive tabbed analytics studio for single projects, workspace root (/statistics), and nested workspace scopes (/projects/:id/statistics) with navigation links and i18n keys.
7. Build the rich TUI Statistics view powered by the new neo-neo-bblessed chart widgets, wired to backlog statistics in TTY mode and as an [S] Statistics sub-view inside the unified TUI.
8. Add unit, CLI, server, Web DOM, and TUI tests; run check:types, biome check, codehygiene, bun test, and bun run build; finalize BACK-898 and commit on main.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Upgraded neo-neo-blessed (branch no-node-pty) with strict-typed BrailleCanvas, Sparkline, BarChart, StackedBar, LineChart, Gauge, Donut, Heatmap, and DataGrid widgets (428/428 Vitest tests passing) and integrated the build via patches/neo-neo-bblessed@1.0.11.patch and src/types/neo-neo-bblessed.d.ts.
Rebuilt src/core/statistics.ts as a pure, browser-safe statistics engine for single projects and recursive nested workspaces, paired with filesystem/workspace loaders in src/core/statistics-loader.ts.
Added CLI backlog statistics (alias stats) with --plain, versioned --json (schemaVersion 1, kind statistics), --days <window>, --project <project> scoping, and interactive TTY TUI mode.
Upgraded server routes (/api/statistics, /workspace/api/statistics, /projects/:id/api/statistics, /statistics SPA route) and static browserSnapshot parity.
Built the zero-dependency internal SVG/CSS chart library under src/web/components/charts/, the tabbed Web Statistics Studio (Portfolio, Pulse & flow, Bottlenecks & aging, Delivery & rigor, Workload & hotspots) across 9 locales, and the interactive neo-neo-bblessed TUI view with [S] hooks in Kanban and workspace TUIs.
Verified check:types (0 errors across 640 files), biome check (0 issues across 488 files), codehygiene, bun run build, and automated unit, CLI, server, Web DOM (575/575 passing), and TUI tests.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Rebuilt Backlog.md 2.0 project and workspace statistics end to end across a single deterministic core engine (src/core/statistics.ts and src/core/statistics-loader.ts), scriptable CLI (backlog statistics / stats with --plain, versioned --json, --project, and --days), server and static-export parity, a reusable zero-dependency SVG/CSS chart library (src/web/components/charts/) powering a 5-tab Web Statistics Studio for single projects and recursive workspaces, and an upgraded neo-neo-bblessed terminal chart widget suite powering the interactive TUI statistics view.
<!-- SECTION:FINAL_SUMMARY:END -->
