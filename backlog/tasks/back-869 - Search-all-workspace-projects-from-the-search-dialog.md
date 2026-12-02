---
id: BACK-869
title: Search all workspace projects from the search dialog
status: In Progress
assignee:
  - '@claude'
created_date: '2026-12-01T21:43:16Z'
updated_date: '2026-12-02T06:46:06Z'
labels:
  - web
dependencies:
  - BACK-868
references:
  - src/web/components/SideNavigation.tsx
  - src/server/index.ts
  - src/core/workspace.ts
type: feature
ordinal: 462000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
With several projects in one workspace, the search of the browser covers only the project that is open, and in the workspace view the field only filters the list of projects by name. A person who remembers a phrase but not the project has to open each project and search again.

Decided on 2026-12-02: a workspace is searched by running each project's own search, in parallel, instead of a separate workspace search. In the browser that is each project's existing search request, so a project's results are the same as on its own pages, including the tasks the browser reads from other branches. Agents do the same with one `backlog --workspace-project <key> search` per project. A first approach through one workspace-wide search (BACK-860) was dropped.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 With a workspace, the dialog searches every project the browser serves, each through that project's own search, in parallel, and groups the results by project with the open project first
- [ ] #2 Each project's results are the ones a search on that project's own pages returns, including tasks the browser reads from other branches
- [ ] #3 A result from another project opens in that project: a task as its task page, a document or decision as its page
- [ ] #4 The search button in the workspace view opens the same dialog, and project names match too, so a project can still be found and opened from it
- [ ] #5 Without a workspace the dialog searches the one project as before
- [ ] #6 A project whose search fails is named with the reason and does not hide the results of the others
- [ ] #7 Each query sends one request per project, all at once, and answers for older text are dropped
- [ ] #8 The workspace CLI instructions tell agents to search every project with one project search per project, run in parallel
- [ ] #9 The dialog reads correctly in light and dark, and at 390 px
- [ ] #10 Tests cover results from two projects, opening a result of another project, a project whose search fails, and one request per project
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 bun run check:types passes when TypeScript touched
- [ ] #2 bun run check . passes when formatting/linting touched
- [ ] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Plan for review (phase 1, 2026-12-02), for the per-project search decided on 2026-12-02. The workspace's own documents and decisions stay out for now by the owner's decision, so criterion #3 and the workspace records in #11 are not covered.

1. SearchDialog.tsx in a workspace: one search per project the browser can open, all at once, each through that project's own search request: `new ApiClient({ projectId, retries: 0 }).search(request)` reaches `/projects/<key>/api/search` with the request the project's own pages send, so its results are theirs, tasks from other branches included. `retries` is an existing ApiClient option: with 0, one query is exactly one request per project, and a failing project settles at once instead of after seconds of retries. The projects searched are the ones in the browser's workspace list (useWorkspace) without an error; one listed with an error gets no request and is named under "Not searched" with that error. The answers for one text are gathered with Promise.allSettled and listed together once the last one settles, so the list never mixes texts; answers for older text are dropped, as now. Without a workspace, `apiClient.search` exactly as now.
2. Statuses: each project's task marks use its configured statuses from `/projects/<key>/api/statuses` (`ApiClient.fetchStatuses`, the read a project page makes for its own marks; it reads only the configuration). The dialog reads them once per opening, with each project's first search, and keeps them for the dialog's life. A project whose statuses read or search fails goes under "Not searched" with the reason.
3. Kept from the first attempt (d1dadfe3):
   - The projects whose names match come first under "Projects". The open project is left out, and Enter on a chosen project opens it at once, even while the search runs.
   - One section per project with results, headed by its mark and sidebar name: the open project first, then workspace file order.
   - No kind captions in a workspace; each kind group keeps an accessible name such as "Orchard Tasks".
   - One ID width, capped at 12ch, with the full ID in its tooltip.
   - "Not searched" after the results, each reason cut to its first line and opened whole by a disclosure button.
   - Results of the open project open in the app; the others are plain links to `/projects/<key>/...` pages.
   - With no matching project, the first choice is the lowest score across sections (every project's search scores by the same rule); without scores, the first section's best match. BACK-868's Enter, derived choice and scrolling stay.
4. Removed from the first attempt: the server route, the shared request parser, the core changes and `fetchWorkspaceSearch` (each project's existing route answers); the workspace records group; the restart entry for projects missing from the browser's list (only listed projects are searched).
5. Sidebar, as in d1dadfe3: one "Search or jump to" button in every view. Find project, its filter state, the overview branches and `onOpenDrawer` (SideNavigation, BrowserFrame) go. WorkspaceNavigation lists every project, and its row for a project it cannot open gets the rows' text size.
6. src/guidelines/cli-instructions/workspace.md: a short section "Search every project": take the keys `backlog workspace list --plain` prints and run one `backlog --workspace-project <key> search "<text>" --plain` per key, in parallel. A project that cannot be read, or whose task IDs need repair, reports it and exits with an error; the others print their results. These commands were checked on a scratch workspace.
7. Tests, src/test/web-search-dialog.test.tsx, with fetch answered per project route:
   - one request per project, all at once, and none for a project listed with an error;
   - groups in order with their names;
   - the overall best match in another project opens its page, and a result of the open project opens in the app;
   - a project whose search fails is named with the reason while the others stay listed;
   - answers for older text are dropped;
   - a matching project other than the open one is chosen first and opens at once;
   - in the workspace view: the button, Ctrl or Cmd+K, and a project found by its name.
   The cases without a workspace stay.
8. Checks: check:types, check ., focused and full tests; screenshots in light, dark and 390 px.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Scope change (2026-12-02): the workspace's own documents and decisions are left out of the search. Reusing a project's search on the records creates folders there, and the owner is reconsidering workspace-owned records. The exact flag in the CLI instructions waits for the owner's decision on naming the workspace project option.
<!-- SECTION:NOTES:END -->
