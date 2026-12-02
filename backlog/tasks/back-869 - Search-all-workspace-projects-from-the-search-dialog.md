---
id: BACK-869
title: Search all workspace projects from the search dialog
status: To Do
assignee:
  - '@claude'
created_date: '2026-12-01T21:43:16Z'
updated_date: '2026-12-02T06:40:42Z'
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
- [ ] #3 The documents and decisions owned by the workspace are searched too and listed as one more group
- [ ] #4 A result from another project opens in that project: a task as its task page, a document or decision as its page
- [ ] #5 The search button in the workspace view opens the same dialog, and project names match too, so a project can still be found and opened from it
- [ ] #6 Without a workspace the dialog searches the one project as before
- [ ] #7 A project whose search fails is named with the reason and does not hide the results of the others
- [ ] #8 Each query sends one request per project, all at once, and answers for older text are dropped
- [ ] #9 The workspace CLI instructions tell agents to search every project with one `backlog --workspace-project <key> search` per project, run in parallel
- [ ] #10 The dialog reads correctly in light and dark, and at 390 px
- [ ] #11 Tests cover results from two projects and the workspace records, opening a result of another project, a project whose search fails, and one request per project
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 bun run check:types passes when TypeScript touched
- [ ] #2 bun run check . passes when formatting/linting touched
- [ ] #3 bun test (or scoped test) passes
<!-- DOD:END -->
