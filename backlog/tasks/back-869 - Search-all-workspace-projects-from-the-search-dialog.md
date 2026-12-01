---
id: BACK-869
title: Search all workspace projects from the search dialog
status: To Do
assignee:
  - '@claude'
created_date: '2026-12-01T21:43:16Z'
labels:
  - web
dependencies:
  - BACK-860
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
