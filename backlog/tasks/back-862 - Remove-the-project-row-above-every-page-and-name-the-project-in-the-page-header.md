---
id: BACK-862
title: >-
  Remove the project row above every page and name the project in the page
  header
status: To Do
assignee:
  - '@claude'
created_date: '2026-12-01T21:42:48Z'
labels:
  - web
dependencies:
  - BACK-857
  - BACK-861
references:
  - src/web/components/Navigation.tsx
  - src/web/components/Layout.tsx
  - src/web/components/BrowserFrame.tsx
  - src/web/components/SideNavigation.tsx
  - src/web/components/RecordPage.tsx
  - src/web/components/TaskPageLayout.tsx
  - src/web/components/WorkspacePage.tsx
type: enhancement
ordinal: 455000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Every project page starts with a row that only says "<Project> powered by Backlog.md" and holds the theme switch. Task, document and decision pages then add their own row with the breadcrumb and the actions, so two rows sit above the content, and a project named Backlog.md reads "Backlog.md powered by Backlog.md". The approved design has no such row. The header of the page is the top of the content panel, the project is named there, and the theme switch and the version sit at the foot of the sidebar. The Backlog.md logo stays at the top of the sidebar.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 No page shows the row with the project name and "powered by Backlog.md"; the header of the page is the first row of the content panel
- [ ] #2 Task, document and decision pages name the project as the first entry of their breadcrumb, with the color dot of the project
- [ ] #3 The list pages (Tasks, Needs feedback, Milestones, Drafts, Docs, Decisions, Statistics and Settings) name the project in a small line above the page title, with the color dot of the project and its task prefix
- [ ] #4 The theme switch and the version are at the foot of the sidebar in the project view and in the workspace view, and the workspace page headers no longer hold the theme switch
- [ ] #5 On a screen that uses the navigation drawer, the button that opens the drawer stays reachable on every page, and the theme switch is reachable inside the drawer
- [ ] #6 The branch indexing message and the duplicate ID warning stay visible while they apply
- [ ] #7 The project is named the same way with and without a workspace file
- [ ] #8 Each page keeps one main landmark and a labelled breadcrumb, and the keyboard order follows the visual order
- [ ] #9 The pages read correctly in light and dark, at desktop width and at 390 px without sideways scrolling
- [ ] #10 Tests cover the project in a task breadcrumb and in a list page header, and tests that looked for the removed row are updated
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 bun run check:types passes when TypeScript touched
- [ ] #2 bun run check . passes when formatting/linting touched
- [ ] #3 bun test (or scoped test) passes
<!-- DOD:END -->
