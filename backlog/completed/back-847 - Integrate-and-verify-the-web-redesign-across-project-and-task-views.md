---
id: BACK-847
title: Integrate and verify the web redesign across project and task views
status: Done
assignee:
  - '@codex'
created_date: '2026-11-30T00:58:00Z'
updated_date: '2026-11-30T01:17:00Z'
labels:
  - web
dependencies: []
references:
  - src/web/App.tsx
  - src/web/components/TaskPageLayout.tsx
  - src/server/project.ts
modified_files:
  - .github/web.jpeg
  - README.md
  - src/server/project.ts
  - src/test/web-app-open-detail-refresh.test.tsx
  - src/test/web-side-navigation-loading.test.tsx
  - src/test/web-task-links.test.ts
  - src/web/App.tsx
  - src/web/components/Layout.tsx
  - src/web/components/SideNavigation.tsx
  - src/web/components/TaskLink.tsx
  - src/web/components/TaskPageLayout.tsx
  - src/web/components/TaskRouteNotice.tsx
  - src/web/components/WorkspaceNavigation.tsx
  - src/web/components/WorkspaceOverview.tsx
  - src/web/components/WorkspacePage.tsx
  - src/web/contexts/WorkspaceContext.tsx
  - src/web/hooks/useDependencyCleanupNotice.tsx
  - src/web/lib/api.ts
  - src/web/lib/task-links.ts
  - src/web/main.tsx
type: task
ordinal: 440000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Verify the combined redesign against the approved Claude screens and the November 30 decisions. The feature PRs cover their own flows. This task owns the behavior where those changes meet, including task panels with file previews, Ready with live updates, and path-based Docs in multi-project views and read-only exports.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 A filtered task panel, its file reader, Expand, and Close keep the correct task, project and filters across reloads and ordinary browser navigation.
- [x] #2 One browser instance can open two projects with the same task and document names. A change from one project appears only in its own views. The Overview leaves both projects unchanged.
- [x] #3 Desktop and narrow layouts in both themes are checked against the original screens and later decisions. Ready uses the same dependency result as the CLI, and an ordinary Markdown file retains its filename and unrelated metadata when edited.
- [x] #4 The combined build, checks and relevant live and read-only browser paths pass. The review includes durable references to the scoped feature PRs.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Combine scoped PRs, resolve changes at shared entry points, and test a real two-project workspace, a standalone project and an offline export. Compare the rendered screens to the source artwork. Fix reproduced interactions and run the combined test suite before marking this task done.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Checked the actual browser across two workspace projects that both contain TASK-2 and preview.yml. Opening a file in the filtered task panel, sharing its URL, reloading, expanding, and closing stayed in the right project and restored the filtered board. Ready used the selected project's client. The Chrome run observed zero unscoped project requests. The combined server, readiness and task navigation checks passed (74 tests).

The selected workspace project now uses the shared sidebar icons and active-page styles. Its seven links stay available after collapsing the sidebar. Chrome verified expanding, collapsing, keyboard navigation, switching projects, and the mobile drawer at 390px. The selected project showed accurate totals for tasks, milestones, drafts, documents and decisions. Creating a draft through the CLI updated its badge in the open browser, and opening Drafts showed the new record. The other project summaries returned only their names and open task counts.

The combined feature branches are #1272–#1284 and #1286–#1288. The running browser was compared to the original Claude design with four projects. Narrow and wide views were checked in both themes. The README screenshot now shows the shipped Ready filter using public project data.

The full local CI profile passed 3,721 tests with 13 skips on the integrated build. The final Markdown correction passed 146 focused tests and was reproduced and verified in Chrome using a file that begins with two thematic breaks around prose. A cold review and a separate full-context review verified project identity, file preservation, task navigation, readiness and the read-only export.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
The redesign now works as a single product. Normal task clicks open a shareable side panel, middle-click opens the dedicated page, and closing returns to the original filters. Overview links, files, edits, and live updates stay with their project. Ready matches the CLI. Ordinary Markdown documents retain their names, bodies and unrelated front matter. Verified light and dark desktop and mobile views against the design, two-project edits in Chrome, keyboard navigation, offline publishing, TypeScript, Biome, the production build and the test suite.
<!-- SECTION:FINAL_SUMMARY:END -->
