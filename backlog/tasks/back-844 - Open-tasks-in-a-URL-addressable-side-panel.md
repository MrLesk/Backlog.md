---
id: BACK-844
title: Open tasks in a URL-addressable side panel
status: Done
assignee:
  - '@codex'
created_date: '2026-11-30T00:49:00Z'
updated_date: '2026-11-30T00:55:00Z'
labels:
  - web
dependencies: []
references:
  - src/web/lib/task-links.ts
  - src/web/components/TaskLink.tsx
  - src/web/components/TaskPageLayout.tsx
  - src/web/App.tsx
modified_files:
  - src/test/web-task-detail-deeplink.test.tsx
  - src/test/web-task-links.test.ts
  - src/web/components/Layout.tsx
  - src/test/web-nested-tasks.test.tsx
  - src/test/web-draft-editing.test.tsx
  - src/web/lib/task-links.ts
  - src/web/components/TaskPageLayout.tsx
  - src/web/components/TaskLink.tsx
  - src/web/components/TaskDetails.tsx
  - src/web/App.tsx
  - src/web/components/TasksPage.tsx
  - src/web/components/TaskCard.tsx
  - README.md
type: feature
ordinal: 439000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
A person reading a task from a list, board, or another browser view wants the task beside its original context and a dedicated page when more space is needed. Keep the current editing and read-only flows in both presentations.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Opening a task with an ordinary click shows its detail in a right-side panel over the current view. The task ID is in the query and reloading or sharing that address restores the panel on that view.
- [x] #2 Task links retain a dedicated-page href for opening in another tab, copying the link, and the browser context menu. Expand opens that full page from the panel.
- [x] #3 Closing returns to the originating view with the same filters and position. Back and Forward work, links between tasks retain that origin, and expanding retains the current record and unfinished edits.
- [x] #4 The panel follows the supplied design with a task header and properties before the description. It works on narrow screens and with a keyboard, shares the full page’s editor, and respects live and read-only access.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Keep the current dedicated task routes as link hrefs. Use the origin’s existing path and query plus task=ID for the side panel. One navigation helper builds both destinations and the return address, and the existing task session reads the selected ID in either presentation.
2. Add a right-aligned panel with a dimmed origin, sticky heading, Expand and Close. Reuse the task detail form, sections and permissions. Expand uses the same task session, so the editor remains intact. Preserve navigation through related tasks, browser history, focus and responsive sizing.
3. Exercise list and board filters, task links, new-tab behavior, reload/share, expanding while editing, history, live and read-only modes. Run focused tests, types, lint, build and a rendered check.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Close and Back retain the view under the panel. Expand replaces that history entry, so one Close returns to the origin. When the user pastes a panel address and expands, the dedicated page remembers its origin even without a previous entry. Related task links stay in the chosen presentation. The panel uses the existing task reader, writer and permissions. BACK-599’s return behavior remains covered; its identity corpus decision still belongs to BACK-599 and BACK-260.

Verified the released browser entry points in Chrome. Native middle-click opened a second tab with the dedicated page on both the live server and a published snapshot. Reloading and pasting a panel address restored it on its filtered board. On a phone and desktop the editor survived Expand and the backdrop confirmed discarding unsaved edits. A shared short task ID initially lost its edited title during expansion; the regression failed before the fix and passed afterward in a test and Chrome. Type checking, Biome, a compiled CLI build and all 420 web tests passed. A separate final review rechecked the navigation and editor behavior.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Ordinary task clicks open a right-side panel with a shareable address. Expand opens the same editor as a full page. Native links open a dedicated page in another tab, and Close restores the original view and filters. The live browser and published snapshots use the same navigation.
<!-- SECTION:FINAL_SUMMARY:END -->
