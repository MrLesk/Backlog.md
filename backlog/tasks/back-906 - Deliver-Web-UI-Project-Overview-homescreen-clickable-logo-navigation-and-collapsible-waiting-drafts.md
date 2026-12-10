---
id: BACK-906
title: >-
  Deliver Web UI Project Overview homescreen, clickable logo navigation, and
  collapsible waiting drafts
status: Done
assignee:
  - '@antigravity'
created_date: '2026-12-09T20:42:27Z'
updated_date: '2026-12-09T21:09:51Z'
labels: []
dependencies: []
modified_files:
  - src/core/overview.ts
  - src/web/lib/workspace-overview.ts
  - src/server/index.ts
  - src/web/components/BrandMark.tsx
  - src/web/components/BrowserFrame.tsx
  - src/web/lib/app-pages.ts
  - src/web/components/SideNavigation.tsx
  - src/web/components/Layout.tsx
  - src/web/components/WorkspaceNavigation.tsx
  - src/web/styles/workspace-overview.css
  - src/web/components/DecisionReviewDrawer.tsx
  - src/web/components/OverviewPrimitives.tsx
  - src/web/components/WorkspaceOverview.tsx
  - src/web/components/ProjectOverview.tsx
  - src/web/App.tsx
  - src/web/i18n/locales/en.ts
  - src/web/i18n/locales/de.ts
  - src/web/i18n/locales/es.ts
  - src/web/i18n/locales/fr.ts
  - src/web/i18n/locales/it.ts
  - src/web/i18n/locales/ja.ts
  - src/web/i18n/locales/ko.ts
  - src/web/i18n/locales/pt-BR.ts
  - src/web/i18n/locales/zh-CN.ts
  - src/test/web-side-navigation-loading.test.tsx
  - src/test/web-workspace-overview.test.tsx
  - src/test/web-project-overview.test.tsx
  - src/test/web-i18n.test.tsx
  - src/test/web-task-detail-deeplink.test.tsx
priority: high
type: feature
ordinal: 486000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Clicking the Backlog.md logo currently does nothing, single-project mode redirects / to /board or /tasks with no Overview homescreen, clicking a child project in the workspace sidebar jumps straight to Tasks instead of its Overview, and Waiting for you neither includes collapsible drafts nor surfaces recently completed tasks on Overview. Build a shared browser-safe Core project overview builder, expose /api/overview in standalone mode as well as workspaces, make BrandMark link to / across desktop, collapsed rail, and mobile drawer headers, add ProjectOverview at / and /projects/<id> with Waiting for you (including collapsible Drafts), In progress, Up next, and Recently completed sections, replace the single-project sidebar Waiting for you shortcut with Overview, and route workspace child project clicks to Overview.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Pure browser-safe src/core/overview.ts builds ProjectOverviewSnapshot (header metadata, Waiting for you questions/proposed decisions/drafts, In progress, Up next, and Recently completed board tasks) and /api/overview serves standalone projects as well as workspace projects
- [x] #2 BrandMark links to / across expanded sidebar, collapsed desktop rail (keeping the logo icon visible separately from the expand button), and mobile drawer header, always opening top-level / in workspaces and ProjectOverview in standalone projects
- [x] #3 Single-project / and workspace child project /projects/<id> render ProjectOverview with New task and Cleanup actions, Waiting for you (open questions, inline DecisionReviewDrawer for proposed decisions, and localStorage-persisted collapsible Drafts), In progress, Up next, and Recently completed sections
- [x] #4 Single-project and selected-project SideNavigation replaces the Waiting for you filter link with Overview above Tasks (with an amber blocker count badge when > 0), WorkspaceNavigation project clicks open /projects/<id> Overview, and WorkspaceOverview supports collapsible Drafts and Recently completed
- [x] #5 All 9 Web locales maintain full i18n parity and typecheck, Biome check, codehygiene, build, and focused unit, server, and Web DOM tests pass
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Create pure browser-safe src/core/overview.ts (computeProjectOverview) unifying ProjectOverview assembly (statusCounts, inProgress, upNext, recentlyCompleted board-Done tasks sorted by updatedDate/createdDate descending with 1-line finalSummary preview, open question entries, proposed decisions, and drafts sorted oldest-first) and reuse it in src/web/lib/workspace-overview.ts and WorkspaceOverview.tsx.
2. Register GET /api/overview for standalone projects in src/server/index.ts (alongside workspace /projects/<id>/api/overview) so standalone / and workspace child projects read identical working-copy overview payloads.
3. Make BrandMark (src/web/components/BrandMark.tsx) an accessible <a href="/"> link (supporting iconOnly mode for the collapsed desktop rail in SideNavigation.tsx and full logo+wordmark in expanded SideNavigation and mobile BrowserFrame.tsx).
4. Update src/web/lib/app-pages.ts, SideNavigation.tsx, Layout.tsx, and WorkspaceNavigation.tsx: add Overview as the first sidebar entry above Tasks (replacing the single-project Waiting for you filter link, with an amber blocker count badge when open questions + proposed decisions > 0), and route workspace child project clicks in WorkspaceNavigation.tsx to projectPageBase(project.id) (/projects/<id> Overview).
5. Build src/web/components/ProjectOverview.tsx (mounted at index route / in src/web/App.tsx when canWrite && sections.tasks) with PageHeader (New task + Cleanup modal trigger when boardDoneCount > 0), Waiting for you (open questions, inline DecisionReviewDrawer, and collapsible Drafts persisted in localStorage), side-by-side In progress and Up next columns, and Recently completed tasks; add the matching collapsible Drafts toggle and Recently completed section to WorkspaceOverview.tsx, and update all 9 locale files.
6. Test plan:
   - Core overview & standalone /api/overview (AC 1): test computeProjectOverview ordering of recentlyCompleted, upNext readiness slicing, and standalone GET /api/overview?records=true response to catch missing standalone route registration or misordered completed/ready tasks.
   - Logo, sidebar, and workspace project click navigation (AC 2, AC 4): extend web-side-navigation-loading.test.tsx and new web-project-overview.test.tsx to catch trapped basename logo links, missing collapsed-rail logo link, or child project clicks bypassing Overview.
   - ProjectOverview & collapsible Drafts (AC 3, AC 4): test ProjectOverview rendering at /, DecisionReviewDrawer review flow, New task / Cleanup triggers, Recently completed summary rows, and localStorage-persisted Drafts collapse/expand across ProjectOverview and WorkspaceOverview.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Extracted OverviewPrimitives.tsx to keep WorkspaceOverview.tsx (381 lines) and ProjectOverview.tsx (410 lines) well under 500 lines with all function cognitive scores <= 14. Left TUI untouched per user scope direction while sharing browser-safe src/core/overview.ts.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Delivered the Web UI Project Overview homescreen, clickable BrandMark logo navigation, and collapsible waiting drafts (BACK-906):
- Added pure browser-safe src/core/overview.ts (computeProjectOverview, firstSummaryLine) and reused it across WorkspaceOverview, workspace-overview.ts, and ProjectOverview; exposed standalone GET /api/overview in src/server/index.ts.
- Made BrandMark a clickable / link across expanded desktop sidebars, collapsed desktop rails (iconOnly above the expand button), and narrow-screen BrowserFrame headers, keeping top-level / navigation in workspaces and zero-reload SPA navigation in single-project mode.
- Mounted ProjectOverview at / (and /projects/<id> for workspace child projects) with New task and Cleanup header actions, Waiting for you (open task questions, inline DecisionReviewDrawer, and localStorage-persisted collapsible Drafts), In progress, Up next, and Recently completed sections.
- Replaced the single-project sidebar Waiting for you filter shortcut with Overview above Tasks (showing an amber count badge for blocking questions and proposed decisions), routed workspace child project clicks in WorkspaceNavigation and ProjectCard headers to /projects/<id>, and added collapsible Drafts plus Recently completed to WorkspaceOverview.
- Updated all 9 Web UI locales with full parity (19,976 assertions in web-i18n.test.tsx) and verified zero TypeScript errors across all Web/Core/Server modules, Biome check (0 issues), codehygiene (0 findings), Web SPA bundle build, and 11 Web/Server test suites.
<!-- SECTION:FINAL_SUMMARY:END -->
