---
id: BACK-1043
title: Send workspace page addresses and Statistics record links to pages that exist
status: Done
assignee:
  - '@claude'
created_date: '2026-12-15T22:23:35Z'
updated_date: '2026-12-16T01:02:07Z'
field_updated_at:
  status: '2026-12-16T00:46:49.725Z'
  assignee: '2026-12-16T00:29:35.287Z'
  content: '2026-12-16T01:02:07.955Z'
labels: []
dependencies: []
references:
  - src/server/index.ts
  - src/web/components/Statistics.tsx
modified_files:
  - src/web/lib/workspace.ts
  - src/server/index.ts
  - src/web/main.tsx
  - src/web/components/StatisticsSections.tsx
  - src/web/components/Statistics.tsx
  - src/test/server-workspace.test.ts
  - src/test/web-statistics-studio.test.tsx
  - src/test/server-workspace-records.test.ts
type: bug
ordinal: 622000
workflow_history:
  - at: '2026-12-15T22:23:36Z'
    status: To Do
  - at: '2026-12-16T00:29:35Z'
    from: To Do
    status: In Progress
  - at: '2026-12-16T00:46:49Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3, 4, 5], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
At a workspace root, typing an address such as /docs, /milestones, /settings or /workspace/settings shows raw JSON with HTTP 400 instead of a page. On workspace Statistics, Open drafts leads to such an address, and Docs, Decisions and Proposed decisions change the address bar without changing the page. People land on a dead end with no way back except the browser.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 At a workspace root, a page address that names no project redirects to the workspace Overview
- [x] #2 API addresses without a project still answer with their JSON error
- [x] #3 On workspace and parent-project Statistics, Docs, Decisions and Proposed decisions open those record pages
- [x] #4 On workspace Statistics, Open drafts opens a page that lists the drafts by project
- [x] #5 Tests cover the redirect, the unchanged API error and one Statistics record link
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Name the pages of a workspace scope (root or parent project) and the router that shows each in one list in src/web/lib/workspace.ts, with helpers for a page address and the router of an address.
2. Server: register the workspace root page routes from that list. At the workspace root, a GET page address without a project that is not an API address or WebSocket upgrade redirects to the Overview; API addresses keep their JSON 400.
3. main.tsx: pick the root and parent-project router from the same list.
4. Statistics: build record links from the list. Docs, Decisions and Proposed decisions load the records page as a new document in a workspace; Open drafts goes to the Overview of the same scope, which lists drafts by project. Tasks links use the same address helper.
5. Tests: server redirect, unchanged GET and PUT API JSON errors, a root workspace page served; workspace Statistics record link loads the page and Open drafts targets the Overview.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Rule: WORKSPACE_PAGE_ROUTERS in src/web/lib/workspace.ts names the pages of a workspace scope (the root or a parent project) and the router that shows each. The server registers these page routes from it for the root and for every parent project (addWorkspacePages in routes()); main.tsx picks the root and parent router with workspaceRouterOf; Statistics builds its workspace addresses with workspacePageAddress. The WorkspacePage and WorkspaceRouter types stay private to that file.
Server: at the workspace root, a GET or HEAD without a project that is not under /api/ or /workspace/api/ and not a WebSocket upgrade answers 302 to /. Other requests keep the JSON 400. Unknown project IDs keep their 404.
Statistics: statisticsRecordHref became statisticsRecordLink, which returns Link props. In a workspace, Docs, Decisions and Proposed decisions load the records page as a document (reloadDocument), because Statistics lives in the Overview router. statisticsProposedDecisionsLink adds ?status=proposed, which DecisionLog reads, to the Bottlenecks Proposed decisions card and to the Waiting on you card when only proposed decisions wait; this applies in a workspace and in a single project. Open drafts leads to the Overview of the same scope, whose Waiting for you lists drafts per project. The unused /milestones option was dropped.
Regression tests failed before the fix: server test got 400 instead of 302; statistics test got /workspace/drafts instead of /, and the Decisions click stayed in the router. The parent reload test (server-workspace-records) passes with either the parent registration or projectPagePaths alone and fails with neither (checked by removing both).
Hand check on a scratch copy of the playground with the source server: curl shows 302 to / for GET and HEAD on /docs and /settings and for GET on /milestones, /workspace/settings, /workspace/drafts, /documentation, /nonsense; 200 HTML for /statistics, /tasks, /architecture, /workspace/decisions, /workspace/documentation and /projects/commerce/decisions/decision-1; 400 JSON for /api/tasks and /workspace/api/nothing; 404 JSON for /projects/nope/tasks. In the browser: root Statistics Open drafts opened the Orbit Cloud Overview listing drafts per project; Docs and Decisions opened All docs and All decisions; Proposed decisions opened /workspace/decisions?status=proposed (5 of 6, Proposed selected) at the root and /projects/commerce/decisions?status=proposed (3 of 4) in Orbit Commerce; Commerce Open drafts opened the Orbit Commerce Overview; /workspace/settings landed on the Overview. Single project (copy of storefront-web): Proposed decisions opened /decisions?status=proposed (1 of 2, Proposed selected). Parent and project pages (/projects/commerce/, /tasks, /board, /projects/storefront-web/statistics) still open their usual views.
Follow-up BACK-1033 (its AC #4): the browser workspace Overview skips the workspace root's own drafts (WorkspaceOverview.tsx, because there is no /workspace/drafts page), while workspace Statistics counts them, so Open drafts at a root with its own drafts does not list those. Keeping the link to the Overview is the better choice until then.
Checks: bun run check:types and bun run check . pass; focused tests (server-workspace, server-workspace-records, web-statistics-studio) 23 pass after the rebase onto e39b3473. The first round also ran the full suite: 1918 pass, 13 skip, 3 fail, all in scripts/update-nix.test.cjs (known, local Node v24). codehygiene flagged nothing in the changed lines.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Workspace page addresses and Statistics record links now follow one rule. WORKSPACE_PAGE_ROUTERS in src/web/lib/workspace.ts lists the pages of a workspace scope (Overview, Tasks, Architecture, Statistics in the Overview router; Documentation and Decisions in the records router). The server serves those addresses from that list at the workspace root and in every parent project, and sends any other GET or HEAD page address without a project to the Overview with a 302; /api/ and /workspace/api/ addresses and socket upgrades keep the JSON 400. main.tsx picks the root and parent-project router from the same list. On workspace and parent-project Statistics, Docs, Decisions and Proposed decisions load the records page, Proposed decisions filtered to proposed (also in a single project), and Open drafts opens the Overview of the same scope, which lists drafts by project.

Tests: server-workspace.test.ts covers the redirect (GET and HEAD), two served workspace pages and the GET API JSON errors; server-workspace-records.test.ts reloads a parent project's decision page; web-statistics-studio.test.tsx covers Open drafts leading to /, the Proposed decisions filter and the Decisions link loading /workspace/decisions. Hand-checked with curl and the browser in a workspace and a single project.

Follow-up: BACK-1033 (AC #4) makes the workspace Overview list the root's own drafts; until then Open drafts at a root with its own drafts does not show those.
<!-- SECTION:FINAL_SUMMARY:END -->
