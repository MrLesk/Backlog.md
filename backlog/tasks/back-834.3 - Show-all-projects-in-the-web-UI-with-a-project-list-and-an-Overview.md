---
id: BACK-834.3
title: Show all projects in the web UI with a project list and an Overview
status: Done
assignee:
  - '@codex'
created_date: '2026-11-23T20:53:00Z'
updated_date: '2026-11-30T01:23:00Z'
labels:
  - web
dependencies:
  - BACK-834.2
  - BACK-828
references:
  - src/web/components/SideNavigation.tsx
  - src/web/App.tsx
modified_files:
  - src/core/workspace.ts
  - src/server/project.ts
  - src/test/cli-decision-content.test.ts
  - src/test/server-workspace.test.ts
  - src/test/web-side-navigation-loading.test.tsx
  - src/test/web-workspace-overview.test.tsx
  - src/web/App.tsx
  - src/web/components/BrowserFrame.tsx
  - src/web/components/Layout.tsx
  - src/web/components/SideNavigation.tsx
  - src/web/components/TaskDetails.tsx
  - src/web/components/TaskFilterPanel.tsx
  - src/web/components/TaskPageLayout.tsx
  - src/web/components/TaskTags.tsx
  - src/web/components/WorkspaceNavigation.tsx
  - src/web/components/WorkspaceOverview.tsx
  - src/web/components/WorkspacePage.tsx
  - src/web/contexts/BrowserAccessContext.tsx
  - src/web/contexts/WorkspaceContext.tsx
  - src/web/lib/api.ts
  - src/web/lib/task-links.ts
  - src/web/lib/workspace-overview.ts
  - src/web/main.tsx
  - src/web/styles/source.css
  - src/web/styles/workspace-overview.css
parent_task_id: BACK-834
priority: medium
type: feature
ordinal: 433000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Third step of the parent task. With a server that serves several projects, the web UI needs a way to move between them and one place that shows what is happening in all of them.

The drawing approved by the maintainer on 2026-11-23 lists the projects in the sidebar, each with a color mark and its number of open tasks, and opens the pages of the chosen project under it. The Overview shows a list called Waiting for you with the proposed decisions and the drafts of every project, and one card per project with its name, task prefix, path, branch, tasks per status, the tasks in progress and the next tasks of the first status in their manual order. Every item opens inside its project.

The Overview reads and links only. The drawing also shows an Add project button. Changing the workspace from the browser is not decided and is not part of this subtask.

To settle with the maintainer at plan review: the label for the monorepo project attribute (BACK-643) where it appears beside a Project, and where the color of a project comes from.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 With a workspace, the sidebar lists its projects with a color mark and the number of open tasks, and choosing one shows the pages of that project (Tasks, Milestones, Drafts, Docs, Decisions, Statistics, Settings) under it.
- [x] #2 The address shows which project a page belongs to, and reloading or sharing it opens the same project and page.
- [x] #3 The Overview shows one card per project with name, task prefix, path, current branch, the number of tasks per status, the tasks in progress and the next tasks of the first status in manual order.
- [x] #4 The Overview lists the proposed decisions and the drafts of every project under Waiting for you, each with its project.
- [x] #5 Every task, decision and draft on the Overview opens inside its own project, and the Overview itself changes nothing.
- [x] #6 A task ID, document ID or decision ID is shown together with its project wherever items of several projects appear in one list.
- [x] #7 A project that cannot be read is shown with the reason on its card and does not hide the others.
- [x] #8 Without a workspace, the sidebar and the start page are the same as in a single-project browser.
- [x] #9 The monorepo project attribute is labeled so that it cannot be mistaken for a Project.
- [x] #10 The Overview and the project list are checked in the running browser UI in light and dark, at desktop and narrow widths, and with the keyboard alone, and tests cover a workspace of two projects and the single-project case.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Use the workspace and stable project identity delivered by BACK-834.1 and BACK-834.2. Gate workspace navigation on the server's workspace mode. Use its project URL and bound API client for each link and read. The selected project keeps the existing pages, sidebar search, editing and live updates. Retain existing standalone and static-export routing.
2. Use the workspace descriptor in manifest order for the project list. Show the project name, color mark and number of open tasks; expand the existing project page links under the selected entry. Use the project’s final configured status to identify completed tasks. Keep an unreadable project's reason with its card. Confirm how to choose colors and how to name the configured monorepo task field before wiring those choices.
3. Render a read-only Overview in the shared shell. Use project-scoped reads for configuration, branch, tasks, decisions and drafts. Reuse the same status counts for that project's badge and card, configured workflow positions for task grouping, and task manual ordering for Up next. Show proposed decisions and the draft summary for each project with its project name and destination. Scope subscriptions, refreshes and results to their owning key. Follow the approved Overview drawing and later task decisions on controls and navigation.
4. Test using two temporary projects with the same task, decision and draft IDs, different titles, and a third unreadable entry. In the first project use a completed task and a next-task order that differs from ID order. In the second use custom status names and more than one intermediate status. Verify per-project counts, progress and next rows, proposed decisions and drafts, correct link targets after reload, and isolation of live changes. Open all seven existing pages under each project. Verify the standalone start page and a published export.
5. Compare Overview, selected project sidebar and error/empty states in Chrome at 1440×960 and 390×844 in light/dark. At desktop check 42px waiting rows, minimum 44px card header, 30px task rows, 10px card radius, 132×6px tally bar and two equal task columns. At narrow widths check stacked columns, project attribution on each mixed row, drawer and absence of horizontal overflow. Use Tab, Enter and Escape to open the Overview, a project and each record link. Check type, Biome and the affected tests before final review.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
The approved monorepo field label in workspace mode is Subproject. Colors follow each manifest key. Two checkouts that share a name show their keys. The browser walk-through covered all seven selected-project destinations, overlapping IDs, standalone mode and export.

Compared the running four-project replica to the author’s light and dark Overview frames. At 1440×960 the waiting rows are 42 px, task rows 30 px and all four project headers 44 px; long paths yield to the counts. At 390×844 the task groups stack, attribution stays visible and the drawer works with Tab, Enter and Escape. Opened and reloaded all seven pages under each of two projects with overlapping task, draft and decision IDs. Verified isolated live edits, an externally created first draft, duplicate names, closed-task return and the direct-link fallback. A checkout containing only a config file with legacy milestone names kept its exact directory and file contents when opening the Overview, subscribing and reading its summaries. Standalone and exported Tasks kept their normal start page.

The project sidebar receives only the configured display name and open-task count from each checkout. The selected project also requests its draft count. Both numbers come from Core, and project status counts follow the same calculation as the CLI. An HTTP regression exposed full task bodies before the change and now confirms the exact compact response. A real browser session confirmed a CLI-created draft refreshes only the selected draft count.

The Ubuntu full run exposed a clock-dependent decision test fixture. Reproduced by keeping the HTTP test clock at the seed time while the separate CLI process advanced. Giving both inputs the same historical updated_date makes both edits change that field. The byte-for-byte output assertion and production serializer are unchanged.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
The workspace root shows per-project task counts, work in progress, the next tasks in manual order, proposed decisions and drafts. Links and live updates identify the owning project. Configured monorepo fields are named Subproject in workspace mode. The original four-project design, two real repositories with overlapping IDs, and a config-only checkout were checked in the browser.
<!-- SECTION:FINAL_SUMMARY:END -->
