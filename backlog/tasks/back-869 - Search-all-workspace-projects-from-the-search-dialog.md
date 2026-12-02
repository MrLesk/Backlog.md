---
id: BACK-869
title: Search all workspace projects from the search dialog
status: In Progress
assignee:
  - '@claude'
created_date: '2026-12-01T21:43:16Z'
updated_date: '2026-12-02T00:56:10Z'
labels:
  - web
dependencies:
  - BACK-860
  - BACK-868
references:
  - src/web/components/SideNavigation.tsx
  - src/server/index.ts
  - src/core/workspace.ts
  - src/core/workspace-search.ts
  - src/web/components/SearchDialog.tsx
  - src/web/lib/api.ts
  - src/web/components/WorkspaceNavigation.tsx
  - src/web/components/BrowserFrame.tsx
type: feature
ordinal: 462000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
With several projects in one workspace, the search of the browser still covers only the project that is open, and in the workspace view the field only filters the list of projects by name. A person who remembers a phrase but not the project has to open each project and search again. The CLI gains `backlog workspace search` for this, and the search dialog should give the same answer.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 With a workspace, the dialog searches every project and the documents and decisions owned by the workspace, and groups the results by project with the open project first
- [ ] #2 For the same text the dialog lists the matches that `backlog workspace search` prints, because both call one core function
- [ ] #3 A result from another project opens in that project: a task as its task page, a document or decision as its page
- [ ] #4 The field in the workspace view opens the same dialog, and project names match too, so a project can still be found and opened from it
- [ ] #5 Without a workspace the dialog searches the one project as before
- [ ] #6 A project that cannot be read is named in the dialog and does not hide the results of the others
- [ ] #7 One query sends one request to the server, not one per project
- [ ] #8 The dialog reads correctly in light and dark, and at 390 px
- [ ] #9 Tests cover results from two projects and the workspace records, opening a result of another project, and a project that cannot be read
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 bun run check:types passes when TypeScript touched
- [ ] #2 bun run check . passes when formatting/linting touched
- [ ] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Plan for review (phase 1). Open decisions are marked "Decision needed".

1. Server route, src/server/index.ts: `GET /api/workspace/search`, registered only when the server runs a workspace file, next to `/api/workspace` and behind the same trusted-request check. It searches the workspace file the server was started with (`this.workspace.file`, the file the workspace record routes already use) and answers `Response.json(await searchWorkspace(file, options))`. Input, with the parameter names of the project route `/api/search`: `query`, `type` (repeatable), `limit`, and the task filters `status`, `priority`, `assignee`, `label`, `modifiedFile` (repeatable). An unknown type or a limit that is not a positive integer answers 400 with the project route's messages. Read-only: `searchWorkspace` writes nothing, creates no folder and runs no Git, and the route never starts a project's content store or search service.
2. Its JSON is the core `WorkspaceSearch` as `searchWorkspace` returns it, the way `/api/search` returns core `SearchResult` records. Not the CLI form `workspaceSearchJson`, because it does not fit the browser: the dialog draws core `SearchResult` records with one row component for one project, for a workspace and for a static export; the CLI form has another shape (`{ type, data }` summaries) and no statuses; and for a Markdown file document it gives the project-relative path and a `./` selector, not the docs-relative path the browser's file page takes. Cost: whole records travel, as on `/api/search` today. Decision needed.
3. Core, src/core/workspace-search.ts: each readable project also returns `statuses` (its configured statuses in workflow order), so the dialog can draw the status mark of a task from any project. `WorkspaceSearchOptions` takes optional `filters` (SearchFilters), handed to the same `SearchIndex.search`, so the dialog's task filters (status:, priority:, label:, assignee:, modifiedFile:) keep working across projects. `backlog workspace search` passes no filters and prints exactly what it prints now, because its formatters pick their fields. Decision needed on the filters (alternative: a workspace search takes only words and type:, and the dialog would have to drop task filters there).
4. Web client, src/web/lib/api.ts: the URL parameters `ApiClient.search` builds move into one `searchParams(options)` function, which gives the project search the same URL as now. New `fetchWorkspaceSearch(options): Promise<WorkspaceSearch>` sends them to `/api/workspace/search` with one plain fetch, without the client's retries, so one query is one request.
5. SearchDialog.tsx. Its mode comes from `useWorkspace()`. Without a workspace (one project, the static export) it searches with `apiClient.search` exactly as now. In a workspace it sends the same request (`searchRequestOf`: words, type:, task filters, at most 15 results, which in a workspace means 15 per project and 15 for the workspace records, as `--limit 15`) to `fetchWorkspaceSearch`. The last finished search keeps its answer, and the list is derived from it while rendering:
   - Projects: in a workspace, the readable projects whose sidebar name contains the text (the rule of Find project), in workspace file order, listed first under the caption "Projects". Each is a link to the project's Tasks page (`projectPageBase(id) + tasksPath`), as its sidebar row. They match the current text, so a project is found without waiting for the search; typing chooses the first option again, as a finished search does.
   - Result groups: without a workspace one group, as now. In a workspace one section for each project with results, headed by its ProjectMark and its name from the workspace list (the sidebar's names): the open project (`selectedId`) first, then the workspace's own records under "Workspace", then the other projects in workspace file order, which is the order `backlog workspace search` prints with the open project moved to the front. Inside a section the kind groups (Tasks, Docs, Decisions) as now. Task marks use the statuses of their project from the answer; without a workspace the `statuses` prop, as now.
   - Not searched: after the list, every project (and the workspace records) the search could not read, with its mark, its name and the reason. The other results stay listed.
   - Links: results of the open project, and every result without a workspace, open in the app as now (TaskLink, Link). Every other result is a plain link that loads its page, as the sidebar's project and workspace rows do: under `/projects/<key>` a task on the current Tasks layout (`createUrlPath(tasksPath, id, title)`), a document at `documentUrlPath(doc)`, a decision at `createRecordUrlPath("/decisions", decision)`; workspace records under `/workspace`. Enter clicks the chosen link as now, so an open task with unsaved edits still asks first.
   - SearchResultList stays a plain function of its input: `projects` and `groups` (each with its owner for the heading, its statuses, the page base its results load under or none, and its results). Positions run through the projects, then the groups and kinds. One listbox; each kind group is a group named "<project> <kind>"; the project headings are presentation; Not searched is outside the listbox.
   - New prop `tasksPath` from SideNavigation, the Tasks page the sidebar's project rows open.
6. SideNavigation.tsx: one "Search or jump to" button in every view; Find project goes. The button, the collapsed sidebar's icon and Ctrl or Cmd+K open the dialog on the Overview and the workspace record pages too. Removed as obsolete: the `overview` branches, the `onOpenDrawer` prop (only Find project's shortcut used it) and the comments about Find project.
7. WorkspaceNavigation.tsx: the `filter` prop, its filtering and "No matching projects" go; the sidebar always lists every project. BrowserFrame.tsx: the drawer callbacks lose `onOpenDrawer`, which nothing uses any more.
8. Tests. src/test/server-workspace.test.ts: with a written workspace file, two projects with matches, workspace records and a missing project, `/api/workspace/search?query=...&limit=15` equals `searchWorkspace` for the same options (after a JSON round trip): results in both projects and in the workspace records, the reason of the missing project; `type=` and `status=` narrow the results of every project. src/test/web-search-dialog.test.tsx: in a project page of a workspace one query sends one request, to `/api/workspace/search`; the sections come in order (open project, Workspace, the other project) with their names; a result of the open project opens in the app, a result of another project and a workspace decision are links that load their pages; a project that cannot be read is named with its reason and the other results stay listed. In the workspace view the sidebar shows the search button, the button and Ctrl or Cmd+K open the dialog, and typing a project's name lists it under Projects as a link to its Tasks page. The drawer case drops `onOpenDrawer`. The cases without a workspace stay as they are and keep proving criterion #5.
9. Checks: check:types, check ., focused and full tests; in a built browser on a scratch workspace (two projects, workspace records, a missing project): light, dark, 390 px, one request per query and its time.
<!-- SECTION:PLAN:END -->
