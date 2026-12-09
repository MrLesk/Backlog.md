---
id: BACK-834.2
title: Serve several projects from one browser server
status: Done
assignee:
  - '@codex'
created_date: '2026-11-23T20:53:00Z'
updated_date: '2026-11-30T01:11:00Z'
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
  - src/core/workspace.ts
  - src/file-system/operations.ts
  - src/test/server-workspace-overview-live.test.ts
  - src/file-system/watch-project-records.ts
  - src/utils/config-watcher.ts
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
- [x] #1 The backlog browser command started for a workspace serves every listed project from one port, with one core per project.
- [x] #2 Every API route and every WebSocket message that refers to project data names its project.
- [x] #3 A request that names a project that is not in the workspace, or names none where one is required, fails with a clear error and changes nothing.
- [x] #4 A change is applied by the core of the project that owns the record, and a change in one project never touches the files of another.
- [x] #5 A file change in one project updates the pages that show that project and does not refresh pages that show another.
- [x] #6 The backlog browser command started in a project without a workspace keeps its current addresses and behavior, so existing links and bookmarks work.
- [x] #7 The browser request validation from BACK-806 applies to every route, and the settings of one project cannot be changed through another.
- [x] #8 Tests start one server over two projects that share a task prefix and cover reads, a change, a live update and an unknown project.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Alex approved the workspace contract on November 30. BACK-834.1 defines the manifest, its discovery, stable project keys and the rule that one physical Backlog data folder can belong to only one key.

1. Resolve the manifest in the effective CLI directory or from `backlog browser --file <path>` before requiring a project root. Use the existing listener options. A single-project invocation keeps its config and address. The workspace invocation leaves its enclosing checkout untouched.
2. Start one Bun listener. Each available manifest entry gets a BrowserProject with its own rooted Core, handlers, content/search services, sockets, timers and cleanup. Mount the same route definitions once per key. Preserve the host/origin check and setting validation. Wait for in-flight service initialization before final disposal.
3. Use `/projects/<key>/…` for pages, assets, API requests and sockets. Missing or unavailable keys fail before processing record data. Read-only `/api/workspace` returns mode and ordered entries with their keys, paths, optional manifest names, current configured names and per-entry errors. The project Overview reads the current checkout through that Core without creating project directories. Only opening that project's own page runs the canonical project migration.
4. Bind each browser client and socket to a single project key. Send the key with each workspace update. Editor pages use the project's full services. Read-only Overview subscriptions share a lightweight file watcher for the project while the Overview or sidebar needs it. Drafts, including promotion, go through the selected client. The application version and shell belong to the server.
5. Resolve task, search, Markdown, Docs, Decisions and editor links under the project's router base. Bun serves web assets. The selected Core and FileSystem own domain files. Keep standalone addresses and the read-only static export's hash links and relative assets.
6. Verify two projects with colliding IDs and filenames over the actual server and in separate Chrome tabs. Check writes on disk, settings, editor targets, live external changes, reconnect, missing keys, config-only workspace purity and compatibility with standalone and static exports. Run focused tests, type checks, Biome and architecture reviews.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Independent client work verified on November 29. Drafts now loads and promotes through ApiClient. Chrome opened /drafts on a temporary project, promoted DRAFT-1 with a single POST and reloaded the list. The promoted title was in To Do on disk and the other draft remained private. The static export opened the promoted task offline and issued zero API requests or WebSocket connections. Both draft client operations on a snapshot returned 405. The draft DOM and server suites passed (15 tests), as did types and Biome. Workspace routes and the project resolver depend on the public contract review.

Verified on November 30 with one listener and separate Chrome tabs. Both projects used TASK-1, doc-1, decision-1 and identical attachment paths. Opening and editing the library task affected only that checkout. An external change refreshed only its tab. After stopping and restarting the server, reconnect recovered a missed edit without losing the selected project. Both versions of the project landing URL work. Close kept the original board and its label filter. Standalone bookmarks and published files opened normally. Published content worked offline without API or socket traffic.

In the combined BACK-831, Docs and Decisions checkout, six Open in editor actions launched the selected fixture editor with the correct absolute file and project working directory. File previews displayed distinct bytes from the two repositories. The published version kept the task file reference as text and showed neither editor actions nor a file preview.

The project picker and read-only Overview leave a config-only project's directory tree unchanged. An Overview opened before the first draft existed showed the draft after its CLI creation. A project page runs the normal migration once: opening Milestones materialized Release under the selected project and left the unopened project's files and directories byte-identical. The CLI and workspace reject entries sharing one physical data directory.

Two independent reviews verified isolation when a project changes its configured data folder while the server is running. Fresh requests receive a restart instruction. Even a write already in progress kept both projects’ files byte-identical. Restoring the original config re-enables the project immediately. A fresh minimal project can use a custom data folder that does not exist yet. Closing the listener releases its project subscriptions and waits for pending initialization.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
One browser server serves all configured projects. Each workspace address and live subscription selects its own Core. Two projects with identical task, document and decision IDs were verified in separate Chrome tabs. The read-only Overview can watch an empty project until its first draft arrives without changing its files. Existing single-project bookmarks and offline exports continue to work. The project-isolation, server and CLI suite passed 280 tests.
<!-- SECTION:FINAL_SUMMARY:END -->
