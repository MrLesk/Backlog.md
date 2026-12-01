---
id: BACK-862
title: >-
  Remove the project row above every page and name the project in the page
  header
status: In Progress
assignee:
  - '@claude'
created_date: '2026-12-01T21:42:48Z'
updated_date: '2026-12-01T22:18:54Z'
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
  - src/web/App.tsx
  - src/web/components/TasksPage.tsx
  - src/web/components/MilestonesPage.tsx
  - src/web/components/DraftsList.tsx
  - src/web/components/Statistics.tsx
  - src/web/components/Settings.tsx
  - src/web/components/BranchIndexingIndicator.tsx
  - src/web/components/WorkspaceNavigation.tsx
  - src/web/components/WorkspaceOverview.tsx
  - src/web/lib/workspace-overview.ts
  - src/web/components/DecisionEditor.tsx
  - src/web/components/TaskDetails.tsx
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

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Frame (BrowserFrame.tsx). Drop the `header` render prop and delete Navigation.tsx. While the navigation drawer is in use (narrower than 64rem), BrowserFrame draws a slim bar above the content panel, on the page background: the button that opens the drawer and the Backlog.md logo (BrandMark, exported from SideNavigation). On every screen the content panel starts with the page's own header.
2. Sidebar foot (SideNavigation.tsx). One foot in the project view and the workspace view, expanded and collapsed: the Settings link as today without a workspace file, then the theme switch with the version beside it (under it when collapsed). The version loads in both views. On narrow screens the theme switch is reached inside the drawer.
3. Project identity (new src/web/contexts/ProjectContext.tsx). AppContent shares the configured project name and task prefix through ProjectProvider. useProject() returns only what the headers need: the name (in a workspace the one the sidebar shows, without one the configured name), the task prefix, the color, and the link to the project's start page (the router path "/" on the project's own pages, a full page link to /projects/<id> from the Overview). One line documents why it is null outside a project: in a workspace the Overview and the workspace's own docs and decisions belong to no project. Without a workspace file the name arrives with the configuration, and useProject says it is still loading until then. Without a workspace file the color is the first project color, the logo teal (workspaceProjectColor becomes projectColor(id | undefined)).
4. Marks (new src/web/components/ProjectMark.tsx). ProjectMark (now drawn from a color) moves out of WorkspaceNavigation.tsx, and the task prefix chip of the Overview card becomes TaskPrefix, so the sidebar, the Overview and the page headers draw both from one place.
5. Page header (new src/web/components/PageHeader.tsx, PageHeader). The single owner of the title row: one h1 per page, the count in mono, the toolbar as children. Above the title, the owner line: the project's mark, name and task prefix; "Workspace" without a dot on the workspace's own records (a dot means a project); none on the Overview. The owner line keeps its height while the name loads. Users:
   - TasksPage; RecordIndexHeader, which passes its title and count to PageHeader and adds only the record toolbar (filter, search, New)
   - the Overview: its header moves into main, inside the part that turns inert under an open task, without the drawer button and the theme switch
   - in place of the headings of Milestones, Drafts, Statistics and Settings (titles from APP_PAGES; nothing else on those pages changes, except that Statistics loses its projectName prop and its subtitle with the old heading)
   - the decision editor: "Edit decision" or "New decision" with Cancel and Save as the toolbar; no breadcrumb and nothing else (BACK-867 rebuilds it)
6. Breadcrumb (PageHeader.tsx, Breadcrumb), shared by RecordReader and TaskPageLayout, labelled "Breadcrumb", with the owner as its first entry:
   - task page: "● Orchard › Tasks › TASK-1"; with a file open: "● Orchard › Tasks › TASK-1 › app.ts"
   - side panel over a project page: "● Orchard › Milestones › TASK-1" (the page beneath, as today)
   - side panel over the Overview, and its expanded page: "● Orchard › TASK-1.2" (the Overview is no page of the project; Close returns to it)
   - documents and decisions: "● Orchard › Docs › doc-1"; workspace records: "Workspace › Docs › doc-1"
   The project entry links to the project's start page; "Workspace" links to the Overview. Every link keeps a hover color and the focus ring. While a project's name is still loading the breadcrumb shows no entry and then its whole trail at once, so no entry moves when the name arrives; in a workspace the name is known from the first paint. Width rule, stated in the component: the breadcrumb keeps at least 12rem beside the page's buttons, which wrap below it when they do not fit; inside it the project name truncates first, then the page label, and the record ID never truncates. At 390 px the side panel's Edit, More actions, Expand and Close leave about 128 px, less than the project dot, the separators and "TASK-1.2" need, so there the buttons take a second row.
7. Task title (TaskDetails.tsx): the page's h1, as the project row held the only h1 before; the tests that query it are updated.
8. Branch indexing indicator. Layout renders it inside main as an overlay: the chip at the bottom left of the page area, clear of the task side panel, and the sweep along its top edge. It takes no space in the flow, so nothing moves when it appears or goes, and its text shows at every width. No notice can meet it: SuccessToast and the dependency cleanup notice (also a SuccessToast) are fixed at the top right of the window, the task link notice at the top center, the disconnected bar along the top. The duplicate ID warning keeps its place above the page.
9. Cleanup. Layout loses projectName; App passes the config to ProjectProvider and no projectName to Layout or Statistics; the source.css comments that name the removed row are updated.
10. Tests. The task breadcrumb names the project first and the project line sits above the Tasks title (web-task-detail-deeplink; its Milestones and Tasks crumbs are found by name). The Overview panel breadcrumb names its project (web-app-open-detail-refresh). The sidebar tests render inside ThemeProvider and check the theme switch in the workspace foot. The tests that query the task title as h2 are updated. Then check:types, check ., the focused tests and the full suite.
<!-- SECTION:PLAN:END -->
