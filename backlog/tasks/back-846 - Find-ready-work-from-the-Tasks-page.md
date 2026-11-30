---
id: BACK-846
title: Find ready work from the Tasks page
status: Done
assignee:
  - '@codex'
created_date: '2026-11-30T00:50:00Z'
updated_date: '2026-11-30T00:57:00Z'
labels:
  - web
dependencies: []
references:
  - https://github.com/MrLesk/Backlog.md/issues/1039
  - https://github.com/MrLesk/Backlog.md/pull/1030
  - src/core/task-detail.ts
  - src/web/components/TasksPage.tsx
modified_files:
  - src/test/web-tasks-page.test.tsx
  - src/web/lib/task-filters.ts
  - src/web/components/TaskToolbar.tsx
  - src/web/components/TasksPage.tsx
  - src/test/readiness-surface-agreement.test.ts
  - src/core/task-detail.ts
  - src/core/search-service.ts
  - src/server/index.ts
  - src/web/lib/api.ts
  - src/web/App.tsx
  - src/test/web-task-detail-deeplink.test.tsx
type: enhancement
ordinal: 438000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
People looking for their next task currently open individual cards to discover unfinished or missing dependencies. Bring the project’s existing readiness result to the Tasks page so a person can find work in either layout.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 One visible Ready control narrows List and Board using Core readiness, preserving each layout’s ordinary order and the other active filters.
- [x] #2 The URL preserves the choice across reloads, layout changes and closing a task. Clearing filters returns to the full list.
- [x] #3 Finishing a dependency updates the live view. The published read-only view supports the same control for exported tasks.
- [x] #4 The running browser is verified at desktop and narrow widths, including keyboard use and a dependency completing.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Use the existing Core list readiness projection for the browser’s task collection and static export. Put Ready alongside the layouts, store its selection in the URL, and preserve normal ordering. Verify against the CLI, a real live update, and the static site.
<!-- SECTION:PLAN:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Ready on the Tasks toolbar applies the same dependency verdict as the CLI in both List and Board. It includes unfinished work regardless of status or assignee. The live server derives readiness from the project’s task collection, and the static site uses its published records and archived dependency statuses. In Chrome, completing a dependency in the CLI revealed the waiting task on the open filtered page. Verified List and Board, other filters, opening and closing a task, keyboard activation, URL reload, and a 390px dark static export. A regression test covers a live connection that drops during a board move. All 134 focused tests, type checks, Biome, and the binary build passed.
<!-- SECTION:FINAL_SUMMARY:END -->
