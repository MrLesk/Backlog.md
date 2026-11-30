---
id: BACK-834.2
title: Serve several projects from one browser server
status: In Progress
assignee:
  - '@codex'
created_date: '2026-11-23T20:53:00Z'
updated_date: '2026-11-30T00:54:00Z'
labels:
  - web
  - core
dependencies:
  - BACK-834.1
references:
  - src/server/index.ts
  - src/web/lib/api.ts
  - src/cli.ts
  - src/web/hooks/useBrowserConnection.ts
  - src/web/components/DraftsList.tsx
  - src/web/App.tsx
modified_files:
  - src/web/lib/api.ts
  - src/web/components/DraftsList.tsx
  - src/test/server-workspace.test.ts
  - src/server/project.ts
  - src/server/index.ts
  - src/web/lib/workspace.ts
  - src/web/contexts/BrowserAccessContext.tsx
  - src/web/hooks/useBrowserConnection.ts
  - src/utils/browser-loading-state.ts
  - src/web/components/Board.tsx
  - src/web/components/CleanupModal.tsx
  - src/web/components/DecisionDetail.tsx
  - src/web/components/DocumentationDetail.tsx
  - src/web/components/DuplicateIdRepairModal.tsx
  - src/web/components/InitializationScreen.tsx
  - src/web/components/MilestonesPage.tsx
  - src/web/components/RecordArchive.tsx
  - src/web/components/Settings.tsx
  - src/web/components/SideNavigation.tsx
  - src/web/components/Statistics.tsx
  - src/web/components/TaskDetails.tsx
  - src/test/server-init.test.ts
  - src/test/server-task-detail-dependency-graph.test.ts
  - src/test/server-due-date-endpoint.test.ts
  - src/test/server-task-project-endpoint.test.ts
  - src/test/readiness-surface-agreement.test.ts
  - src/test/malformed-checklist-marks.test.ts
  - src/test/server-documents-endpoint.test.ts
  - src/test/server-statistics-endpoint.test.ts
  - src/test/server-tasks-spa-fallback.test.ts
  - src/test/server-loading-progress.test.ts
  - src/test/server-reorder-publication.test.ts
  - src/test/server-hostname.test.ts
  - src/test/server-search-endpoint.test.ts
  - src/test/server-duplicate-repair.test.ts
  - src/test/test-utils.ts
  - README.md
  - src/cli.ts
  - src/test/cli-browser-port.test.ts
  - src/test/mermaid-markdown.test.tsx
  - src/test/web-in-place-refresh.test.tsx
  - src/web/App.tsx
  - src/web/components/MermaidMarkdown.tsx
  - src/web/main.tsx
parent_task_id: BACK-834
priority: medium
type: feature
ordinal: 432000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Second step of the parent task. The browser server holds one core today. No API route and no WebSocket message says which project it is about, the web client uses a fixed `/api` base, and starting the server changes the process working directory once for bundled assets.

To show several projects from one port, every request and every live update has to name its project, and a change has to reach the core of the project that owns the record. Document and decision IDs are the same in every project and many projects share the task prefix, so the project can never be worked out from an ID.

This subtask changes the server and the plumbing of the web client. The pages a person sees stay the same. The project list and the Overview come in the next subtask.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The backlog browser command started for a workspace serves every listed project from one port, with one core per project.
- [ ] #2 Every API route and every WebSocket message that refers to project data names its project.
- [ ] #3 A request that names a project that is not in the workspace, or names none where one is required, fails with a clear error and changes nothing.
- [ ] #4 A change is applied by the core of the project that owns the record, and a change in one project never touches the files of another.
- [ ] #5 A file change in one project updates the pages that show that project and does not refresh pages that show another.
- [ ] #6 The backlog browser command started in a project without a workspace keeps its current addresses and behavior, so existing links and bookmarks work.
- [ ] #7 The browser request validation from BACK-806 applies to every route, and the settings of one project cannot be changed through another.
- [ ] #8 Tests start one server over two projects that share a task prefix and cover reads, a change, a live update and an unknown project.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 bun run check:types passes when TypeScript touched
- [ ] #2 bun run check . passes when formatting/linting touched
- [ ] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Proposed for maintainer review. BACK-834.1 defines the workspace file, discovery and stable project key. Its public contract must be approved before implementation.

1. Teach `backlog browser` to start from the workspace file in the effective CLI directory, or from an explicit `--file <path>`, using the resolver from BACK-834.1. Check this before requiring a project root or running a project migration. With a workspace use the existing listener defaults and CLI host/port/open flags. Without a workspace keep existing project configuration, browser addresses and launch behavior. Resolve all project roots before the one server starts its bundled assets.
2. Keep one Bun listener. Move the current project handlers, one Core rooted at that checkout, content/search services, loading state, subscriptions, sockets and debounce timer into a per-project owner. Register the existing API routes once with a selected-project argument. Use the workspace key to look up that owner for each request. Never set a global “current project.” Keep the host/origin guard before selection, including upgrades, and the existing settings validation inside the selected handler. Stop each project’s timers, watchers, services and sockets on shutdown.
3. Use `/projects/<key>/tasks` and the same prefix for other project pages, `/projects/<key>/api/...` for project reads and commands, and `/projects/<key>/ws` for live updates. Reject missing, unknown or unavailable projects before any read or mutation. Keep single-project addresses and socket messages working. Return a read-only descriptor at `GET /api/workspace` with single/workspace mode and workspace entries in manifest order (key, name, path and any entry error). The existing project status endpoint can expose a nullable current branch through that Core’s Git reader for BACK-834.3.
4. Bind each workspace socket to its selected owner when it upgrades. Send its project key in every project data/loading notification and deliver it only to that owner’s subscribers. Reconnect to the same URL and refresh only that project. Bind one browser API client to the same project prefix for its full lifetime. A project page uses that client for all calls, including draft listing and promotion, and a new selection gets fresh page state. The Overview can read two named clients in parallel. Keep the version request and application shell global. Keep the static export’s snapshot, relative assets, hash links and offline reads working.
5. Generate workspace project links through the router’s project base so reload, opening a new tab and Close stay in the selected project with its original filters. Route project-owned Markdown asset URLs to that project’s web asset handler. Bun serves web assets. Domain file reads for the file viewer and editor resolve through the selected Core and FileSystem, including the new routes from BACK-831 and the record editor work once integrated. Never choose an editor target relative to the process working directory.
6. Start one real listener with two temporary projects sharing TASK-1, document/decision/draft IDs and asset names. Verify selected reads, a task or draft mutation, a settings change, editor path selection with a stub launcher, and scoped WebSocket loading, updates and reconnect after a filesystem change. Check that A stays unchanged when B changes, including A’s open socket. Exercise missing, unknown and unavailable projects and the existing request guard. Re-run single-project bookmarks, export reads with networking disabled, focused tests, types and Biome. Inspect the two projects in separate browser tabs and switch between them before finalizing.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Independent client work verified on November 29. Drafts now loads and promotes through ApiClient. Chrome opened /drafts on a temporary project, promoted DRAFT-1 with a single POST and reloaded the list. The promoted title was in To Do on disk and the other draft remained private. The static export opened the promoted task offline and issued zero API requests or WebSocket connections. Both draft client operations on a snapshot returned 405. The draft DOM and server suites passed (15 tests), as did types and Biome. Workspace routes and the project resolver depend on the public contract review.
<!-- SECTION:NOTES:END -->
