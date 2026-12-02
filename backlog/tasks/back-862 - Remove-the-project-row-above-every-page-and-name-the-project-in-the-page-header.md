---
id: BACK-862
title: >-
  Remove the project row above every page and name the project in the page
  header
status: Done
assignee:
  - '@claude'
created_date: '2026-12-01T21:42:48Z'
updated_date: '2026-12-02T00:00:37Z'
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
modified_files:
  - src/web/lib/workspace-overview.ts
  - src/web/components/ProjectMark.tsx
  - src/web/components/WorkspaceNavigation.tsx
  - src/web/components/WorkspaceOverview.tsx
  - src/web/contexts/ProjectContext.tsx
  - src/web/components/PageHeader.tsx
  - src/web/components/SideNavigation.tsx
  - src/web/components/BrowserFrame.tsx
  - src/web/components/BranchIndexingIndicator.tsx
  - src/web/components/Layout.tsx
  - src/web/components/Navigation.tsx
  - src/web/components/WorkspacePage.tsx
  - src/web/App.tsx
  - src/web/components/TasksPage.tsx
  - src/web/components/RecordPage.tsx
  - src/web/components/TaskPageLayout.tsx
  - src/web/components/TaskDetails.tsx
  - src/web/components/MilestonesPage.tsx
  - src/web/components/DraftsList.tsx
  - src/web/components/Statistics.tsx
  - src/web/components/Settings.tsx
  - src/web/components/DecisionEditor.tsx
  - src/web/styles/source.css
  - src/test/web-task-file-viewer.test.tsx
  - src/test/web-task-details-keyboard-shortcuts.test.tsx
  - src/test/web-app-open-detail-refresh.test.tsx
  - src/test/web-side-navigation-loading.test.tsx
  - src/test/web-task-detail-deeplink.test.tsx
  - src/test/web-branch-indexing-indicator.test.tsx
  - src/web/components/BrandMark.tsx
  - src/web/components/ThemeToggle.tsx
  - src/web/components/WorkspaceRecords.tsx
type: enhancement
ordinal: 455000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Every project page starts with a row that only says "<Project> powered by Backlog.md" and holds the theme switch. Task, document and decision pages then add their own row with the breadcrumb and the actions, so two rows sit above the content, and a project named Backlog.md reads "Backlog.md powered by Backlog.md". The approved design has no such row. The header of the page is the top of the content panel, the project is named there, and the theme switch and the version sit at the foot of the sidebar. The Backlog.md logo stays at the top of the sidebar.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 No page shows the row with the project name and "powered by Backlog.md"; the header of the page is the first row of the content panel
- [x] #2 Task, document and decision pages name the project as the first entry of their breadcrumb, with the color dot of the project
- [x] #3 The list pages (Tasks, Needs feedback, Milestones, Drafts, Docs, Decisions, Statistics and Settings) name the project in a small line above the page title, with the color dot of the project and its task prefix
- [x] #4 The theme switch and the version are at the foot of the sidebar in the project view and in the workspace view, and the workspace page headers no longer hold the theme switch
- [x] #5 On a screen that uses the navigation drawer, the button that opens the drawer stays reachable on every page, and the theme switch is reachable inside the drawer
- [x] #6 The branch indexing message and the duplicate ID warning stay visible while they apply
- [x] #7 The project is named the same way with and without a workspace file
- [x] #8 Each page keeps one main landmark and a labelled breadcrumb, and the keyboard order follows the visual order
- [x] #9 The pages read correctly in light and dark, at desktop width and at 390 px without sideways scrolling
- [x] #10 Tests cover the project in a task breadcrumb and in a list page header, and tests that looked for the removed row are updated
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Frame (BrowserFrame.tsx). Drop the `header` render prop and delete Navigation.tsx. While the navigation drawer is in use (narrower than 64rem), BrowserFrame draws a slim bar above the content panel, on the page background: the button that opens the drawer and the Backlog.md logo (BrandMark, in its own file, which the sidebar also shows). On every screen the content panel starts with the page's own header.
2. Sidebar foot (SideNavigation.tsx). One foot in the project view and the workspace view, expanded and collapsed: the Settings link as today without a workspace file, then the theme switch, an outline moon or sun at the sidebar's icon size, with the version beside it (under it when collapsed). The version loads in both views. On narrow screens the theme switch is reached inside the drawer.
3. Project identity (new src/web/contexts/ProjectContext.tsx). AppContent shares the configured project name and task prefix through ProjectProvider. usePageOwner(), the one hook headers use, returns the project, "loading", the workspace on its own records, or null on the Overview. The project holds only what the headers need: the name (in a workspace the one the sidebar shows, without one the configured name), the task prefix, the workspace key that picks the color of its mark, and the link to the project's start page (the router path "/" on the project's own pages, a full page link to /projects/<id> from the Overview). Without a workspace file the name arrives with the configuration, and the hook says it is still loading until then. The task prefix stays as configured; TaskPrefix shows it in capitals. Without a workspace file the color is the first project color, the logo teal (workspaceProjectColor becomes projectColor(id | undefined)).
4. Marks (new src/web/components/ProjectMark.tsx). ProjectMark moves out of WorkspaceNavigation.tsx (it keeps taking the workspace key, as the Waiting for you rows pass it), and the task prefix chip of the Overview card becomes TaskPrefix, so the sidebar, the Overview and the page headers draw both from one place.
5. Page header (new src/web/components/PageHeader.tsx, PageHeader). The single owner of the title row: one h1 per page, the count in mono, the toolbar as children. Above the title, the owner line: the project's mark, name and task prefix; "Workspace" without a dot on the workspace's own records (a dot means a project); none on the Overview. The owner line keeps its height while the name loads. Users:
   - TasksPage; RecordIndexHeader, which passes its title and count to PageHeader and adds only the record toolbar (filter, search, New)
   - the Overview: its header moves into main, inside the part that turns inert under an open task, without the drawer button and the theme switch
   - in place of the headings of Milestones, Drafts, Statistics and Settings (titles from APP_PAGES; nothing else on those pages changes, except that Statistics loses its projectName prop and its subtitle with the old heading)
   - the decision editor: "Edit decision" or "New decision" with Cancel and Save as the toolbar; no breadcrumb and nothing else (BACK-867 rebuilds it)
   - the loading and error states of the workspace's own records (Docs or Decisions, owner Workspace)
6. Breadcrumb (PageHeader.tsx, Breadcrumb), shared by RecordReader and TaskPageLayout, labelled "Breadcrumb", with the owner as its first entry:
   - task page: "● Orchard › Tasks › TASK-1"; with a file open: "● Orchard › Tasks › TASK-1 › app.ts"
   - side panel over a project page: "● Orchard › Milestones › TASK-1" (the page beneath, as today)
   - side panel over the Overview, and its expanded page: "● Orchard › TASK-1.2" (the Overview is no page of the project; Close returns to it)
   - documents and decisions: "● Orchard › Docs › doc-1"; workspace records: "Workspace › Docs › doc-1"
   The project entry links to the project's start page; "Workspace" links to the Overview. Every link keeps a hover color and the focus ring. While a project's name is still loading the breadcrumb shows no entry and then its whole trail at once, so no entry moves when the name arrives; in a workspace the name is known from the first paint. Width rule, stated in the component: the breadcrumb keeps at least 12rem beside the page's buttons, which wrap below it when they do not fit; inside it the project name gives way first, down to its mark; then the page's own entry (a record ID or a file name) wraps onto more lines, while the page label keeps its width. At 390 px the side panel's Edit, More actions, Expand and Close leave about 128 px, less than the project dot, the separators and "TASK-1.2" need, so there the buttons take a second row.
7. Task title (TaskDetails.tsx): the page's h1, as the project row held the only h1 before; the tests that query it are updated.
8. Branch indexing indicator. Layout renders it inside main as an overlay: the chip at the bottom left of the page area, clear of the task side panel from 640 px up, and the sweep along its top edge. It takes no space in the flow, so nothing moves when it appears or goes, its text shows at every width, and clicks pass through it to what it covers. No notice can meet it: SuccessToast and the dependency cleanup notice (also a SuccessToast) are fixed at the top right of the window, the task link notice at the top center, the disconnected bar along the top. The duplicate ID warning keeps its place above the page.
9. Cleanup. Layout loses projectName; App passes the config to ProjectProvider and no projectName to Layout or Statistics, and takes the window title from the config instead of a copy of the name; the source.css comments that name the removed row are updated.
10. Tests. The task breadcrumb names the project first and the project line sits above the Tasks title (web-task-detail-deeplink; its Milestones and Tasks crumbs are found by name). The Overview panel breadcrumb names its project (web-app-open-detail-refresh). The sidebar tests render inside ThemeProvider and check the theme switch in the workspace foot. The tests that query the task title as h2 are updated. Then check:types, check ., the focused tests and the full suite.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
- Headers ask one hook, usePageOwner() in ProjectContext.tsx, what the page belongs to: a project, "loading", the workspace on its own records, or nothing on the Overview. The project carries the workspace key that picks its mark's color, because ProjectMark keeps its id prop, which the Waiting for you rows pass. The task prefix stays as configured; TaskPrefix shows it in capitals for the Overview card and the headers alike.
- A project's name is missing only without a workspace file, until the configuration loads. Meanwhile the owner line keeps its height, and the breadcrumb shows no entry, then its whole trail at once. If the configuration fails to load, the breadcrumb stays empty while the page shows the error.
- Breadcrumb width: the breadcrumb takes `flex: 1 1 12rem` in its head, so the head's buttons wrap below it by width alone, never because a name arrived. Inside it, the project entry starts from no width and grows into the room the other entries leave (`flex-1 max-w-max min-w-4`), so it gives way first, down to its mark. The page's own entry (record ID or file name) then wraps (`min-w-0 wrap-anywhere`). The page label and a task ID leading back from a file keep their full width. Measured at 390 px for `guides/running-the-backlog-browser-as-a-service.md`: project 16 px (its mark), Docs 31 px, path 257 px on two lines, every entry inside the panel, no sideways scrolling. At 1440 px all three entries sit on one line.
- The Overview's PageHeader stays in place above the Overview's scroll area, inside the part that turns inert under an open task.
- The four old pages and the decision editor take PageHeader at the top of the page, outside their padded containers. Titles come from APP_PAGES ("Drafts" instead of "Draft Tasks", "Statistics" instead of "<Project> Statistics"); Statistics' subtitle and projectName prop went with its heading. The workspace records' loading and error states show PageHeader (Docs or Decisions, owner Workspace).
- Indexing chip: inside main, absolute bottom-3 left-3, z-20, text shown at every width. Clicks pass through it (it covers a full-width side panel below 640 px), so it carries no hover title; screen readers get the full message. Its sweep runs along main's top edge. SuccessToast (including the dependency cleanup notice) is fixed at the top right of the window, the task link notice at the top center, the disconnected bar across the top.
- codehygiene: the new files are clean. In edited files the flags sit on unchanged lines, except DecisionEditor's field block, whose depth comes from the wrapper the PageHeader swap needs (BACK-867 rebuilds the editor).

- Final validation on 4ea64ec1: check:types and check . pass; the 51 jsdom test files pass (527 tests). Headless Chrome on fixture copies: at 390 px one main and one h1 per page, no sideways scrolling, tab order Open navigation, List, Board, Ready; the drawer opens with the theme switch inside and Escape returns focus to its button; at 1440 px the document head tabs project, Docs, Edit; the side panel keeps one main and one breadcrumb. Screenshots of the long-path breadcrumb at 390 px, the sidebar foot (expanded and collapsed, light and dark) and the scrolled Overview were reviewed. The plain single-process bun run test fails tests that also fail on the base commit (Node 24 against the Nix test's 26.12.1, and cross-file interference); the CI-style isolated run passed in full on the first implementation commit.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Removed the project row (Navigation.tsx) above every page. Page headers now name the project:
- PageHeader, on the list pages, the Overview, the decision editor and the workspace records' loading and error states, shows an owner line above one h1 with its count. The line holds the project's mark, name and task prefix, or Workspace on the workspace's own records.
- A shared Breadcrumb on task, document and decision pages starts with the project, or Workspace, and links to its start page.

The theme switch and the version moved to the sidebar's foot in both views. On drawer screens, a bar above the content panel holds the drawer button and the logo. The branch indexing chip floats at the bottom left of the page area without taking space or catching clicks. The duplicate ID warning keeps its place.

Tests cover the project in a task breadcrumb (with and without a workspace file) and in the Tasks header, and the theme switch in the workspace sidebar. Tests that relied on the old breadcrumb, the h2 task title or the chip's title were updated. Verified with types, Biome, all jsdom tests, and headless Chrome at 390 and 1440 px in light and dark.

Known: groma/systems/backlog-md/containers/web-ui/components/app-shell.md still lists the deleted src/web/components/Navigation.tsx; the Groma map changes only through its CLI.

Left to the follow-up tasks:
- Drafts, Statistics and Settings show no header while loading or failing (BACK-863 to BACK-866).
- Settings formats the task prefix itself (BACK-866).
- The decision editor's layout (BACK-867).
<!-- SECTION:FINAL_SUMMARY:END -->
