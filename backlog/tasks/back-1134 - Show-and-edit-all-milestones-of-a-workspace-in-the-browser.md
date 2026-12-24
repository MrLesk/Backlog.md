---
id: BACK-1134
title: Show and edit all milestones of a workspace in the browser
status: Done
assignee:
  - '@claude'
created_date: '2026-12-24T21:27:34Z'
updated_date: '2026-12-24T22:16:43Z'
field_updated_at:
  status: '2026-12-24T21:54:29.625Z'
  content: '2026-12-24T22:16:43.983Z'
labels: []
dependencies: []
references:
  - BACK-1127
  - BACK-1130
  - https://github.com/MrLesk/Backlog.md/issues/1376
modified_files:
  - groma/systems/backlog-md/containers/web-ui/components/milestones-page.md
  - groma/systems/backlog-md/containers/web-ui/components/ui-controls.md
  - groma/systems/backlog-md/containers/web-ui/components/workspace-pages.md
  - src/core/milestones.ts
  - src/server/index.ts
  - src/server/project.ts
  - src/test/server-workspace.test.ts
  - src/test/web-workspace-overview.test.tsx
  - src/test/workspace-milestones.test.ts
  - src/web/components/MilestoneDialog.tsx
  - src/web/components/MilestoneGroups.tsx
  - src/web/components/MilestonesPage.tsx
  - src/web/components/SuperprojectTasksView.tsx
  - src/web/components/WorkspaceMilestones.tsx
  - src/web/components/WorkspaceNavigation.tsx
  - src/web/components/WorkspacePage.tsx
  - src/web/hooks/useMilestoneActions.tsx
  - src/web/i18n/locales/de.ts
  - src/web/i18n/locales/en.ts
  - src/web/i18n/locales/es.ts
  - src/web/i18n/locales/fr.ts
  - src/web/i18n/locales/it.ts
  - src/web/i18n/locales/ja.ts
  - src/web/i18n/locales/ko.ts
  - src/web/i18n/locales/pt-BR.ts
  - src/web/i18n/locales/zh-CN.ts
  - src/web/lib/api.ts
  - src/web/lib/use-workspace-milestones.ts
  - src/web/lib/workspace-milestones.ts
  - src/web/lib/workspace.ts
type: feature
ordinal: 692000
workflow_history:
  - at: '2026-12-24T21:27:37Z'
    status: In Progress
  - at: '2026-12-24T21:54:29Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
A workspace milestone can be linked to a milestone in each project (BACK-1127), and All tasks in the browser can be filtered by it (BACK-1130). But nobody can see all milestones of the workspace with their progress in the browser, create a workspace milestone there, or choose its projects. People who do not use the command line cannot plan a release across projects. This task adds the page All milestones for a workspace and for a nested workspace.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The sidebar has All milestones between All tasks and All docs, for the workspace (/milestones) and for a nested workspace (/projects/shop/milestones)
- [x] #2 The page shows the rows of milestone list in the same order, each with done and total tasks, progress and due date, and the linked milestones indented below on every level, including archived ones and links that cannot be followed
- [x] #3 The title of a row opens All tasks with exactly the tasks that the row counts
- [x] #4 Completed and archived milestones are in two folded groups below the active ones
- [x] #5 New milestone creates a workspace milestone and links the checked projects, as milestone add --link does
- [x] #6 Edit changes title, due date and linked projects in one save; a refused title or project leaves all files unchanged, and saving without a change sends nothing
- [x] #7 In a nested workspace, a save links and unlinks the projects that the person chose, also when names repeat on two levels
- [x] #8 Archive, Remove, Restore and Delete work as on a project's Milestones page and change nothing in linked projects; milestones of other projects have no actions
- [x] #9 The page updates itself when a task or milestone of any project changes, and shows an error with Retry when the milestones cannot be read
- [x] #10 A project's own Milestones page behaves as before
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Core (src/core/milestones.ts): `editMilestone` applies title, due date and the full list of linked projects. It checks everything with the existing plan functions, then writes with `unlinkMilestone`, `renameMilestone` and `linkMilestone`. The rule "which links belong to this project" moves out of `unlinkMilestone`, so both use it.
2. Server: `GET /workspace/api/milestones` gets `archived=true`. The milestone routes of the owning project accept `linkedProjects`.
3. Project names: the browser names a project by its folder, because the folder is the same at every level of the workspace. Keys and tree paths are not. One function in src/web/lib/workspace-milestones.ts builds the choices of the dialog.
4. Browser actions: one hook with its dialogs for new, edit, archive, remove, restore and delete, moved out of `MilestonesPage.tsx`. The bar of a group and the archived rows move to a shared file.
5. The page `WorkspaceMilestones.tsx`: rows with their linked milestones below, folded groups for completed and archived ones, New milestone, error with Retry. `useWorkspaceMilestones` also reads the archived rows and reports a failed request.
6. Address, sidebar and breadcrumb for the workspace and for a nested workspace. "All milestones" becomes a navigation text.
7. Tests: the edit over a nested workspace, also through the server with the choices of the browser, and the page. Compiled build in a demo workspace: light and dark, phone, keyboard, long titles, 20 milestones, 15 projects.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
The rules are here:
- `editMilestone` in src/core/milestones.ts is the one edit of title, due date and linked projects. The terminal UI can use it later.
- `projectField` in src/web/lib/workspace-milestones.ts decides which projects the dialog offers and how a request names them. It uses the folder of a project, because a key or a tree path can name another project in a nested workspace.
- `useMilestoneActions` in src/web/hooks/useMilestoneActions.tsx has all actions and dialogs for milestones. The Milestones page of a project and All milestones both use it.
- `useWorkspaceMilestones` in src/web/lib/use-workspace-milestones.ts still decides when the rows are read. It now also returns the error, and All tasks ignores it as before.

An error in the middle of an edit now ends with "Try again to finish." instead of "Run the command again to finish.", because the browser shows it too.

Limit: when another program deletes a milestone from the archive, the open page shows it until the next change or a reload. The archive folder is not watched. This is the same on the Milestones page of a project.

The dialogs, menus and questions of the Milestones page of a project were compared with a build from before this change. Their HTML is identical.

The key in a link names its project first (`linksToProject` in src/core/milestones.ts). Before, a project with the display name "Billing" could lose its link when someone unlinked the project with the key `billing`. This also happened with `milestone unlink` in the command line.

The page reads its rows again after each action, although the server announces changes. A delete in the archive is not announced, because the archive folder is not watched.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
A workspace has the page All milestones, also for a nested workspace. It shows the rows of `backlog milestone list` with the linked milestones below each one, and completed and archived milestones in two folded groups. People can create a milestone, choose its projects, edit, archive, remove, restore and delete it there. Milestones of other projects are changed in their own project. An edit is checked completely before the first file is written. Checked with new tests for the core, the server with a nested workspace and the page, and with the full suite. Checked by hand in the compiled build: keyboard and focus, long titles, 20 milestones, 15 projects, an empty workspace, a phone width, light and dark, a write error in the middle of an edit, and updates after changes with the command line.
<!-- SECTION:FINAL_SUMMARY:END -->
