---
id: BACK-869
title: Search all workspace projects from the search dialog
status: Done
assignee:
  - '@claude'
created_date: '2026-12-01T21:43:16Z'
updated_date: '2026-12-02T02:17:25Z'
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
modified_files:
  - src/core/workspace-search.ts
  - src/server/index.ts
  - src/web/lib/api.ts
  - src/web/components/SearchDialog.tsx
  - src/web/components/SideNavigation.tsx
  - src/web/components/WorkspaceNavigation.tsx
  - src/web/components/BrowserFrame.tsx
  - src/test/web-search-dialog.test.tsx
  - src/test/server-workspace.test.ts
  - src/server/search-request.ts
  - src/server/project.ts
type: feature
ordinal: 462000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
With several projects in one workspace, the search of the browser still covers only the project that is open, and in the workspace view the field only filters the list of projects by name. A person who remembers a phrase but not the project has to open each project and search again. The CLI gains `backlog workspace search` for this, and the search dialog should give the same answer.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 With a workspace, the dialog searches every project and the documents and decisions owned by the workspace, and groups the results by project with the open project first
- [x] #2 For the same text the dialog lists the matches that `backlog workspace search` prints, because both call one core function
- [x] #3 A result from another project opens in that project: a task as its task page, a document or decision as its page
- [x] #4 The field in the workspace view opens the same dialog, and project names match too, so a project can still be found and opened from it
- [x] #5 Without a workspace the dialog searches the one project as before
- [x] #6 A project that cannot be read is named in the dialog and does not hide the results of the others
- [x] #7 One query sends one request to the server, not one per project
- [x] #8 The dialog reads correctly in light and dark, and at 390 px
- [x] #9 Tests cover results from two projects and the workspace records, opening a result of another project, and a project that cannot be read
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Plan approved in review (2026-12-02), built on the finished BACK-868. Answers of the review:
- Task filters across projects: an optional `filters` on `WorkspaceSearchOptions`, applied per project by `SearchIndex`. `backlog workspace search` stays unchanged in this task, as the browser's search already accepts filters (label:, assignee:) that `backlog search` has no flag for. CLI flags for workspace search are a follow-up for the owner.
- The route returns the core `WorkspaceSearch` as `searchWorkspace` gives it, like `/api/search` returns core records. The size of full records in both routes is a follow-up.
- `statuses` for each readable project in `WorkspaceSearch`; the output of `backlog workspace search` stays byte-identical, checked as BACK-860 did.
- Project names match in every workspace dialog and are listed first under "Projects". When a project matches, the first matching project is the first choice, and Enter opens a chosen project at once, even while the search runs. With no matching project the first choice is the overall best match: the lowest score across projects, or the first listed result when the text holds only filters; an Enter pressed while the text is being searched waits for its answer, as BACK-868 does.
- 15 results per project and for the workspace's own records; unreadable projects under "Not searched" after the results, outside the listbox; results of the workspace's own records load their page. The list stays scrolled to the chosen row.
- No docs change. The final report names the stale project list after a change of the workspace file, which is not fixed here.

1. Server route, src/server/index.ts: `GET /api/workspace/search`, registered only when the server runs a workspace file, next to `/api/workspace` and behind the same trusted-request check. It searches the workspace file the server was started with (the file the workspace record routes use) and answers `Response.json(await searchWorkspace(file, options))`. Input, with the parameter names of the project route `/api/search`: `query`, `type` (repeatable), `limit`, and the task filters `status`, `priority`, `assignee`, `label`, `modifiedFile` (repeatable). Types and limit are checked as that route checks them (400 with its messages). Read-only: `searchWorkspace` writes nothing, creates no folder and runs no Git, and the route never starts a project's content store or search service.
2. Core, src/core/workspace-search.ts: each readable project returns its `statuses` (configured, in workflow order); `WorkspaceSearchOptions` takes optional `filters`, handed to the same `SearchIndex.search`.
3. Web client, src/web/lib/api.ts: the URL parameters `ApiClient.search` builds move into one `searchParams(options)` function (the project search keeps the same URL). New `fetchWorkspaceSearch(options)` sends them to `/api/workspace/search` with one plain fetch, without the client's retries, so one query is one request.
4. SearchDialog.tsx. Its mode comes from `useWorkspace()`. Without a workspace (one project, the static export) it searches with `apiClient.search` exactly as now; in a workspace it sends the same request (`searchRequestOf`) to `fetchWorkspaceSearch`. The last finished search keeps its answer, and the list is derived from it while rendering:
   - Projects: in a workspace, the projects the browser can open whose sidebar name contains the text (Find project's rule), in workspace file order, first under the caption "Projects". Each links to the project's Tasks page (`projectPageBase(id) + tasksPath`), as its sidebar row; matched from the current text.
   - Groups: without a workspace one group, as now. In a workspace a group for each project and for the workspace's own records that found something, headed by the project's mark and sidebar name, or "Workspace" without a mark, as page headers name an owner: the open project first, then the order `backlog workspace search` prints (the workspace's records, then the projects in file order). Inside a group the kinds as now; a task's mark uses the statuses of its project.
   - Not searched: after the list and outside the listbox, each project or the workspace's records the search could not read, with its name and the reason.
   - Links: results of the open project, and all results without a workspace, open in the app as now (TaskLink, Link). Other results are plain links that load their page, as the sidebar's project and workspace rows do: under `/projects/<key>` a task on the current Tasks layout (`createUrlPath(tasksPath, id, title)`), `documentUrlPath(doc)`, `createRecordUrlPath("/decisions", decision)`; workspace records under `/workspace`.
   - Choice: the arrow keys and the pointer move it for the text and the answer on screen; otherwise the first choice holds (the first matching project, else the overall best match). One ID width for the whole list; project rows keep the ID cell empty, so names line up with titles.
   - SearchResultList stays a plain function of the arranged list it is given: the matching projects and the groups, with each option's position in the order the arrow keys follow. Each kind group is a group named "<project> <kind>"; headings are presentation.
   - New prop `tasksPath` from SideNavigation.
5. SideNavigation.tsx: one "Search or jump to" button in every view; Find project and its filter state go. The button, the collapsed sidebar's icon and Ctrl or Cmd+K open the dialog on the Overview and the workspace record pages too. The `onOpenDrawer` prop goes (only Find project's shortcut used it).
6. WorkspaceNavigation.tsx: the `filter` prop, its filtering and "No matching projects" go. BrowserFrame.tsx: the drawer callbacks lose `onOpenDrawer`.
7. Tests. src/test/server-workspace.test.ts: with a written workspace file, two projects with matches, workspace records and a missing project, the route equals `searchWorkspace` for the same options (after a JSON round trip), with results in both projects and the workspace records, the missing project's reason, each project's statuses, and `type=` and `status=` narrowing every project. src/test/web-search-dialog.test.tsx: in a workspace project page one query is one request to `/api/workspace/search`; groups in order with their names; Enter opens the overall best match in another project as a page of its own; a result of the open project opens in the app; a workspace decision loads its page; a project that cannot be read is named with its reason while the others stay listed; a matching project is chosen first and Enter opens it at once while the search runs. In the workspace view the sidebar shows the search button, Ctrl or Cmd+K opens the dialog, and a project's name lists it under Projects. The drawer case drops `onOpenDrawer`; the cases without a workspace stay and keep proving criterion #5.
8. Checks: check:types, check ., focused and full tests, `backlog workspace search` byte-identical before and after (plain and JSON variants), codehygiene on the changed files; screenshots in a built browser on a scratch workspace in light, dark and at 390 px.

Review round (2026-12-02), taken as asked:
9. A project in the workspace search that the browser's list of projects does not have (the workspace file gained it after the browser started) goes under "Not searched" with "Restart backlog browser to open this project." instead of results whose links would answer 404.
10. One ID width for the list, capped at 12ch; a longer ID is cut and shows whole in its tooltip.
11. Projects rows show the mark and the name, without an ID cell; the open project is not offered there.
12. In a workspace the kinds have no captions: each project's heading (mark and name in ink, Workspace with an empty 16 px mark slot, names lined up with the rows) names the group, and each kind group keeps an accessible name such as "Orchard Tasks". Without a workspace the kind captions stay.
13. "Not searched": each entry is a button with the name and the first line of the reason cut on one line; it opens the whole reason below, with its line breaks, as a status group of the Tasks list opens (aria-expanded, same chevron, at the end of the row).
14. One parser for both search routes: `readSearchRequest` in src/server/search-request.ts reads the query, types, limit and every filter value as `/api/search` did (same checks and messages); the project route keeps its configuration checks, the workspace route applies every filter as given in every project. `fetchWorkspaceSearch` takes every option, so nothing is sent and ignored.
15. Code: `GroupOwner` is `{ id?, name }`; `opensInAnotherPage?: { base }` says where a result opens; `arrangeList` records each group's best match; SearchResultList builds each option's link attributes once.
16. The sidebar's row for a project that cannot be opened gets the rows' text size.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Implemented as approved, on the finished BACK-868.

- Core: readable projects of `WorkspaceSearch` carry `statuses` (their configured workflow); `WorkspaceSearchOptions.filters` reaches `SearchIndex.search` in every project.
- Server: `GET /api/workspace/search` (workspace mode only) reads the parameters of `/api/search` (query, type, limit, status, priority, assignee, label, modifiedFile), checks type and limit as that route does, and answers `searchWorkspace(workspaceFile, options)` as it is.
- Web client: `searchParams()` builds the parameters for both routes; `fetchWorkspaceSearch()` sends one plain request.
- Dialog: the list is derived while rendering from the last answer and the text: matching projects first (Find project's rule, projects the browser can open), then one group per project with results (the open project first, then the workspace's records, then file order), each with its mark and sidebar name, or "Workspace" without a mark. "Not searched" lists unreadable projects with their reason outside the listbox. Results of the open project open in the app; all others are plain links to `/projects/<key>/...` or `/workspace/...`. The chosen option is derived: the one the arrow keys or the pointer moved to, for the current text and answer, otherwise the first choice (first matching project, else the lowest score across groups, else the first group's first result). Enter on a chosen project opens it at once, even while searching; otherwise BACK-868's waiting Enter. One ID width for the whole list; project rows keep the ID cell empty.
- Sidebar: one search button in every view; Find project, its filter state, the overview branches and `onOpenDrawer` (in SideNavigation and BrowserFrame) are gone; WorkspaceNavigation always lists every project.

Verification:
- Tests: src/test/server-workspace.test.ts gains the route case (equal to `searchWorkspace` after a JSON round trip, both projects and the workspace records, the missing project's reason, a project's own statuses, type and status filters per project, 400 for an unknown type). src/test/web-search-dialog.test.tsx gains four workspace cases (one request per query, groups in order with names, unreadable project named; Enter on the best match of another project loads its page, an open-project result opens in the app, a workspace decision links to /workspace; a matching project chosen first and opened at once while the search runs; the workspace view's button, Ctrl+K and a project found by its name). The four fail on BACK-868's dialog and sidebar and pass with this change; the existing ten cases pass unchanged except the drawer case, which no longer passes `onOpenDrawer`.
- `backlog workspace search`: 18 command variants (plain, JSON, default mode, --type, --limit, no match, empty query, unsupported type, invalid limit, --file, --workspace-file, --help, and workspace list) give byte-identical stdout, stderr and exit codes before and after the change, on a copy of the scratch workspace.
- Built browser (headless Chrome, scratch workspace with two projects, workspace records and a missing project, and a single project): light, dark and 390 px; one request to /api/workspace/search per query; Enter on another project's best match loads /projects/pear/tasks/PEAR-1/invoice-page with its task page; a project name and Enter load /projects/pear/tasks before the search answers; an open-project result opens over the Tasks page; a workspace decision loads /workspace/decisions/1/send-invoices-in-utc; no sideways scroll at 390 px.
- Codehygiene on the changed lines: one nested ternary in the new server test, replaced by a `titleOf` helper; the other findings are on untouched lines.

After the heads-up that a project with duplicate task IDs comes back unreadable with the multi-line duplicate warning as its reason: each "Not searched" entry shows the name, and below it the reason with its line breaks and indents kept (whitespace-pre-wrap). The results and "Not searched" now share one scroll area under the field, so a long reason cannot squeeze the results out. Checked in the built browser with that warning injected into the page's answer for one project: light, dark, 390 px, no sideways scroll.

Full `bun run test`: 3812 pass, 13 skip, 24 fail, which is the known set: 3 server timeouts (server-hostname, server-project-files), 18 from the DEBUG leak (cli-decision-archive, cli-create-preserves-existing-files), 3 update-nix (Node version). Those files pass when run alone (28, 36 and 34 tests). Focused rerun after the last change: 520 pass in 49 files (all web-*.test.tsx, server-workspace, workspace-search).

Review round (2026-12-02), on the rebased branch (345156e5, with BACK-860's duplicate task ID check):
- Tests: src/test/web-search-dialog.test.tsx has 15 cases. The workspace cases now cover a project with duplicate task IDs (its reason opens whole from its first line), a project the browser does not serve (named with the restart reason, its results not listed), and the open project left out of Projects. The "opens at once" case asserts the page load and the status line instead of the request count. All five workspace cases fail on the dialog of the previous commit and pass now. src/test/server-workspace.test.ts adds excludeStatus applied in every project, and the same 400 answers from both routes for an unknown type and a limit of 0.
- The project route `/api/search` gives identical status and body for 24 requests (limits, types, plural and comma-separated filters, refused values) before and after the parser moved, compared between the previous binary and the new source on one project.
- `backlog workspace search` and `workspace list`: 18 variants byte-identical between the base (b8a9bb08) and this branch, on a fixture with a duplicate-ID project and a missing one.
- Focused tests: 798 pass in 84 files (all web-*.test.tsx and server-*.test.ts, workspace-search, readiness-surface-agreement, search-service, search-command-query). check:types and check . pass. Codehygiene finds nothing on the changed lines.
- Built browser, scratch workspace with a long document path, a duplicate-ID project, a missing project and a project added to the workspace file after start: light, dark and 390 px, no sideways scroll; the sidebar's row of the missing project at 13 px (14 px in the drawer), as the other rows.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
The browser's search dialog now searches the whole workspace. With a workspace file, one request to the new `GET /api/workspace/search` runs `searchWorkspace`, the core function behind `backlog workspace search`, over every project and the workspace's own documents and decisions. Each readable project also returns its statuses, and the task filters apply per project; the CLI output is unchanged. The route reads its request with the parser it now shares with `/api/search`.

The dialog lists the other projects whose names match first (Enter opens the first one at once), then the results grouped by project with the open project first, then "Not searched" with each project's reason cut to one line that opens whole. Results of the open project open in the app; the others are links to their pages in their project or under /workspace. The sidebar's search button replaces Find project in the workspace view; without a workspace the dialog searches the one project as before.

Verification: 15 dialog cases and the workspace server cases (the route equals `searchWorkspace`, filters apply per project, both routes refuse a bad request alike); `backlog workspace search` byte-identical in 18 variants; `/api/search` identical for 24 requests across the parser move; 798 focused tests pass; the built browser checked in light, dark and at 390 px.

Known, not changed here: in a workspace the open project's results come from its working copy, as `backlog workspace search` reads it, so tasks from other branches are missing and a project with duplicate task IDs cannot be searched from its own page; this is left to the owner as a decision. The browser reads its list of projects once at start: a project added to the workspace file later is named under "Not searched" with a restart hint, and a removed one stays in the sidebar until a restart.
<!-- SECTION:FINAL_SUMMARY:END -->
