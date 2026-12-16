---
id: BACK-1014
title: Make the portfolio's All filter count projects like the header does
status: Done
assignee:
  - '@claude'
created_date: '2026-12-15T21:52:30Z'
updated_date: '2026-12-16T01:28:18Z'
field_updated_at:
  status: '2026-12-16T01:28:18.973Z'
  assignee: '2026-12-16T01:17:14.795Z'
  content: '2026-12-16T01:28:18.973Z'
labels: []
dependencies: []
references:
  - src/core/statistics-portfolio.ts
modified_files:
  - src/test/web-statistics-studio.test.tsx
  - src/core/statistics-portfolio.ts
type: bug
ordinal: 593000
workflow_history:
  - at: '2026-12-15T21:52:31Z'
    status: To Do
  - at: '2026-12-16T01:17:14Z'
    from: To Do
    status: In Progress
  - at: '2026-12-16T01:19:19Z'
    checked: {ac: [1, 2, 3, 4]}
  - at: '2026-12-16T01:28:18Z'
    from: In Progress
    status: Done
    checked: {dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
In a workspace the Statistics header says "5 projects" and the first filter of the portfolio says "All 7". The header counts projects; the filter also counts the two parent rows that group them. The other filters (Healthy 3, Starved 2) count projects only, so "All" is the one that differs. The terminal and the browser share the rule and show the same mismatch.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 In a workspace with five projects under two parents, the All filter shows 5 in the browser and in the terminal.
- [x] #2 All still lists the complete hierarchy including the parent rows.
- [x] #3 The health filters and their counts are unchanged.
- [x] #4 The count beside All equals the project count in the Statistics header for a workspace without failed mounts.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Core already counts the projects once: scope.projectCount (computeWorkspaceStatistics, leaf projects without a failed mount), shown by the CLI header, the terminal header and the browser Portfolio tab badge. The browser page header counts the same leaves from the workspace list.
2. portfolioFilters (src/core/statistics-portfolio.ts), the helper the browser and the terminal both use for their filter pills, counts All as portfolio.nodes.length, which adds the parent rows. Make it use snapshot.scope.projectCount. The All list itself (filterAndSortPortfolioNodes) and the health counts (archetypeCounts) stay as they are. No change in either interface.
3. Test: the workspace studio test in src/test/web-statistics-studio.test.tsx already clicks "All 4" beside the header "3 projects" (three projects, one parent row). Make it expect "All 3" and still show the parent row after the click; show it failing first. portfolioFilters scores cognitive 5, so no unit test of its own.
4. Terminal check: headless render of the Portfolio tab with five projects under two parents. Browser check on a throwaway workspace (port above 6500, --config to the worktree bunfig.toml, stop by PID).
5. Types, Biome, focused tests, full suite once, codehygiene.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
The project count already lives in core: scope.projectCount from computeWorkspaceStatistics counts the leaf projects in scope that mounted without an error. The CLI header ("Workspace Statistics (N projects)"), the terminal header ("(N repos)") and the browser's Portfolio tab badge show it. The browser page header counts the same leaves from the workspace list, so the two agree when no mount fails, which is the condition AC #4 names.

portfolioFilters (src/core/statistics-portfolio.ts) builds the filter pills for both the browser and the terminal. All now takes its count from snapshot.scope.projectCount instead of portfolio.nodes.length, which also counted the parent rows. Neither interface counts anything itself. What All lists (filterAndSortPortfolioNodes) and the health counts (archetypeCounts) are unchanged. With failed mounts, All counts the projects that loaded, like the header, while the list still shows the failed rows.

Test: the workspace studio test in src/test/web-statistics-studio.test.tsx (three projects, one parent row, header "3 projects") now looks for "All 3" and still sees the parent row after clicking it. It failed before the change: there was no "All 3" pill because the pill read "All 4". portfolioFilters scores cognitive 5 in cccc, so it has no unit test of its own.

Terminal: a headless render of the Portfolio tab with five projects under two parents (scratch script) shows "Orbit (5 repos)" and "All 5   Healthy 3   Starved 1   Complete 1" at 148x40 and 80x24. The list keeps the rows "▸ commerce" (2 repos) and "▸ platform" (3 repos).

Browser: a copy of the playground workspace (Orbit Cloud: five projects under Orbit Commerce and Orbit Platform) was served from source on port 6541 and stopped by its PID. The page header reads "5 projects", the tab "Portfolio 5" and the pills "All 5", "Healthy 3", "Starved 2". After Starved and then All, the list again shows Orbit Commerce and Orbit Platform with their projects.

Checks: bun run check:types and bun run check . pass; focused tests web-statistics-studio, tui-statistics and statistics: 36 pass; codehygiene finds nothing on the changed lines. Full bun run test on 14a9e667: 1949 pass, 13 skip, 5 fail. Three are the known environment-only failures in scripts/update-nix.test.cjs. Two are file-watcher timing tests in src/test/content-store.test.ts ("includes a new untracked task saved by another process during the initial scan", "lists new hidden Markdown files with their exact paths in live updates"), which also failed once when run alone and then passed alone (71 pass) on a second run, with the machine at load average 22 on 10 cores; this change does not reach ContentStore.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Workspace Statistics, Portfolio: the All filter now shows the number of projects, the same core figure (scope.projectCount) as the Statistics header, the Portfolio tab badge and the terminal header. Before, it showed the number of portfolio rows, which adds the parent rows that group projects (playground: "All 7" under "5 projects", now "All 5"). The count is set once in core, in portfolioFilters, which the browser and the terminal both use for their filter pills; neither interface counts. All still lists every row, parent rows included, and the health filters keep their counts. With a failed mount, All counts the projects that loaded, like the header, while the list still shows the failed row.
<!-- SECTION:FINAL_SUMMARY:END -->
