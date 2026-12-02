---
id: BACK-869
title: Search all workspace projects from the search dialog
status: In Progress
assignee:
  - '@claude'
created_date: '2026-12-01T21:43:16Z'
updated_date: '2026-12-02T07:55:43Z'
labels:
  - web
dependencies:
  - BACK-868
references:
  - src/web/components/SideNavigation.tsx
  - src/web/components/SearchDialog.tsx
  - src/web/hooks/useProjectSearches.ts
modified_files:
  - src/web/components/SideNavigation.tsx
  - src/web/components/WorkspaceNavigation.tsx
  - src/web/components/BrowserFrame.tsx
  - src/web/components/SearchDialog.tsx
  - src/test/web-search-dialog.test.tsx
  - src/web/lib/workspace.ts
  - src/web/lib/api.ts
  - src/web/hooks/useProjectSearches.ts
  - src/server/project.ts
type: feature
ordinal: 462000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
With several projects in one workspace, the search of the browser covers only the project that is open, and in the workspace view the field only filters the list of projects by name. A person who remembers a phrase but not the project has to open each project and search again.

Decided on 2026-12-02: a workspace is searched by running each project's own search, in parallel, instead of a separate workspace search. In the browser that is each project's existing search request, so a project's results are the same as on its own pages, including the tasks the browser reads from other branches. Agents do the same by running one regular search per project, in parallel. A first approach through one workspace-wide search (BACK-860) was dropped.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 With a workspace, the dialog searches every project the browser serves, each through that project's own search, in parallel, and groups the results by project with the open project first
- [ ] #2 Each project's results are the ones a search on that project's own pages returns, including tasks the browser reads from other branches
- [ ] #3 A result from another project opens in that project: a task as its task page, a document or decision as its page
- [ ] #4 The search button in the workspace view opens the same dialog, and project names match too, so a project can still be found and opened from it
- [ ] #5 Without a workspace the dialog searches the one project as before
- [ ] #6 A project whose search fails is named with the reason and does not hide the results of the others
- [ ] #7 Each query sends one search request per project, all at once, and answers for older text are dropped; each project's statuses are read once per opening
- [ ] #8 The dialog reads correctly in light and dark, and at 390 px
- [ ] #9 Tests cover results from two projects, opening a result of another project, a project whose search fails, and one request per project
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 bun run check:types passes when TypeScript touched
- [ ] #2 bun run check . passes when formatting/linting touched
- [ ] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Plan (phase 1, 2026-12-02, updated after review round 1), for the per-project search decided on 2026-12-02. The workspace's own documents and decisions stay out of the dialog for now: until BACK-870 lands, a search in a workspace folder fetches and creates the missing backlog folders. BACK-874 adds them to the dialog afterwards. The CLI instructions on searching every project moved to BACK-872.

1. Searching a workspace (src/web/hooks/useProjectSearches.ts, used by SearchDialog.tsx): one search per project the browser can open, all at once, each through that project's own search request: `new ApiClient({ projectId, retries: 0 }).search(request)` reaches `/projects/<key>/api/search` with the request the project's own pages send, so its results are theirs, tasks from other branches included. `retries` is an existing ApiClient option: with 0, one query is exactly one request per project, and a failing project answers at once instead of after seconds of retries. The projects searched are the ones in the browser's workspace list (useWorkspace) without an error; one listed with an error gets no request and is named under "Not searched" with that error. Each project's search catches its own failure and answers with the reason, so `Promise.all` over the per-project answers never rejects: it resolves once every project has answered, and the list shows them together and never mixes texts. Answers for older text are dropped, as now. Without a workspace, `apiClient.search` exactly as now.
2. Statuses: each project's task marks use its configured statuses from `/projects/<key>/api/statuses` (`ApiClient.fetchStatuses`, the read a project page makes for its own marks; it reads only the configuration). The hook reads them with each project's first search and keeps them while the dialog is open; a read that fails is not kept, so the next query reads them again. A project whose statuses read or search fails goes under "Not searched" with the reason.
3. Kept from the first attempt of this task, which went through one workspace-wide search route:
   - The projects whose names match come first under "Projects". The open project is left out, and Enter on a chosen project opens it at once, even while the search runs.
   - One section per project with results, headed by its mark and sidebar name: the open project first, then workspace file order.
   - No kind captions in a workspace; each kind group keeps an accessible name such as "Orchard Tasks".
   - One ID width, capped at 12ch, with the full ID in its tooltip.
   - "Not searched" after the results, each reason cut to its first line and opened whole by a disclosure button.
   - Results of the open project open in the app; the others are plain links to `/projects/<key>/...` pages.
4. First choice: a project whose name matches; otherwise the best match of the first section, which is the open project's when it found something, or else that of the first project in workspace file order that did. Scores of different projects are not compared. BACK-868's Enter, derived choice and scrolling stay.
5. Removed from the first attempt: the server route, the shared request parser, the core changes and `fetchWorkspaceSearch` (each project's existing route answers); the workspace records group; the restart entry for projects missing from the browser's list (only listed projects are searched).
6. Sidebar, as in the first attempt: one "Search or jump to" button in every view. Find project, its filter state, the overview branches and `onOpenDrawer` (SideNavigation, BrowserFrame) go. WorkspaceNavigation lists every project, and its row for a project it cannot open gets the rows' text size. A project's sidebar row and a project found by name in the dialog link to its Tasks page through one helper, `projectTasksPage` in src/web/lib/workspace.ts.
7. Tests (criterion #9), src/test/web-search-dialog.test.tsx, with fetch answered per project route:
   - one request per project, all at once, and none for a project listed with an error;
   - groups in order with their names;
   - the open project's best match is chosen first even when another project's search scores better; another project's result, chosen with the arrow keys, loads its page, and a result of the open project opens in the app;
   - a project whose search fails is named with the reason while the others stay listed;
   - answers for older text are dropped; statuses are read once, and read again with the next query after a failed read;
   - a matching project other than the open one is chosen first and opens at once;
   - in the workspace view: the button, Ctrl or Cmd+K, and a project found by its name.
   The cases without a workspace stay.
8. Checks: check:types, check ., focused and full tests; screenshots in light, dark and 390 px (criterion #8).
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Scope (2026-12-02):
- The workspace's own documents and decisions stay out of the dialog: until BACK-870 lands, a search in a workspace folder fetches and creates the missing backlog folders. BACK-874 adds them to the dialog afterwards.
- The criterion for the CLI instructions on searching every project moved to BACK-872, which renames the workspace project option to `--project <key>` and writes that section. src/guidelines/cli-instructions/workspace.md is unchanged here.

Decision (owner, 2026-12-02): reading a project through its regular API sets it up the way opening its page does: the fetch, loading other branches into memory, and creating the standard backlog folders the project is missing. Searching from the dialog may therefore do that for every project of the workspace. Measured costs: the first search took 2.0 s with a `git fetch` on a large project, later searches 0.5 s, and server memory went from 59 MB to about 650 MB. Details, on a scratch workspace with a full copy of this repository (356 branches, 10 days of cross-branch reading, remote operations on) and two small projects:
- first search: 2.0 s for the big project, with a `git fetch` (FETCH_HEAD appeared), about 0.02 s for the small ones; the dialog waits about 2.05 s;
- later searches: 0.50 to 0.57 s for the big project (its search refreshes tasks each time), 1 to 2 ms for the small ones;
- server memory: 59 MB idle, 648 MB after the first search, 737 MB after another; the content stores stay up for the session;
- a config-only project got its whole `tracker/` tree from one `/api/search`; `/api/statuses` writes nothing.
The comment above `BrowserProject.open` in src/server/project.ts now says that a project's search sets it up as its pages do; that comment is the only server change.

What the code does:
- src/web/hooks/useProjectSearches.ts sends each project's own search at once: `new ApiClient({ projectId, retries: 0 }).search(request)` to `/projects/<key>/api/search`, one request per project. Each project's search catches its own failure and answers with the reason, so `Promise.all` over the per-project answers resolves once every project has answered. A project the workspace list shows with an error gets no request. Statuses come from `/projects/<key>/api/statuses` with each project's first search and are kept while the dialog is open; a failed read is dropped, so the next query reads them again.
- src/web/components/SearchDialog.tsx lists the hook's answers in a workspace: projects whose names match first, then one section per project (the open project first, then workspace file order), then "Not searched". The first choice is a matching project, or else the best match of the first section; scores of different projects are not compared. The status line says "Search failed" only when no project could be searched; otherwise each failure is named with its reason. The search reads the project list from a ref, so the list's updates (counts arriving) do not search again.
- Kept from the first attempt of this task, which went through one workspace-wide search route: the Projects group (the open project left out, Enter on a chosen project at once), sections per project, no kind captions in a workspace, the 12ch ID cap, "Not searched" with folded reasons, other projects' results as their own pages, and the sidebar's single "Search or jump to" button instead of Find project (SideNavigation, WorkspaceNavigation, BrowserFrame).
- src/web/lib/workspace.ts: `projectTasksPage` gives a project's Tasks page link to the sidebar's project rows and the dialog's matching projects.
- src/web/lib/api.ts: a request sent once that fails without an answer (the dialog's searches, and the `fetchWithoutRetry` calls) now says "Request failed: <reason>" instead of "Request failed after 1 attempts: <reason>"; requests sent several times keep the count. Callers tell these errors apart with `instanceof NetworkError`, not by the text. `BrowserSearchOptions` is exported for the hook.
- The one-project "failed" answer and the every-project-failed rule stay separate: a failed workspace search keeps each project's reason under "Not searched", which one "failed" value would drop, and the one-project search has no project to name.

Verification:
- src/test/web-search-dialog.test.tsx: 19 cases, 9 of them in a workspace. Review round 1 added two and changed one, and all three fail on the previous dialog: statuses read again with the next query after a failed read; on Pear Store's page its best match chosen first although Orchard, first in the workspace file, finds a closer match; on Orchard's page Orchard's task chosen first, Pear Store's task reached with the arrow keys and its page loaded. The other workspace cases: one request per project sent before any answer and listed together, none for a project listed with an error; older text's answers dropped and statuses read once; a failed search and a listed error named with reasons that open whole; "Search failed" when no project could be searched; a matching project other than the open one chosen first and opened at once; the workspace view's button, Ctrl+K and a project found by name.
- check:types and check . pass, the web and search tests pass (622 in 62 files), and codehygiene finds nothing on the changed lines. Full suite: 3811 pass, 13 skip, 24 fail and 3 errors, the same set as before this round: 3 update-nix tests, 18 decision and document tests that fail only in the full run (a DEBUG setting leaks between files) and pass alone, 3 server timeouts, and 3 `socket hang up` errors between server tests.
- Built browser from source on a scratch workspace: on Orchard's page "invoice" chose Orchard's best match; Pear Store, whose first statuses read was made to fail, was under "Not searched" with "Failed to fetch statuses" and listed with the next query (two statuses reads); a project whose search lost its connection read "Request failed: Failed to fetch"; the arrow keys reached PEAR-1 and Enter loaded /projects/pear/tasks/PEAR-1/invoice-page. Light, dark and 390 px were checked in phase 2 with no sideways scroll; this round changes no styles.
<!-- SECTION:NOTES:END -->
