---
id: BACK-1176
title: Sort task views by newest first or earliest due date
status: Done
assignee:
  - '@codex'
created_date: '2026-12-28T20:59:51Z'
updated_date: '2026-12-28T21:22:18Z'
field_updated_at:
  content: '2026-12-28T21:22:18.929Z'
  status: '2026-12-28T21:22:18.929Z'
labels: []
dependencies: []
references:
  - https://github.com/MrLesk/Backlog.md/issues/1458
  - https://github.com/MrLesk/Backlog.md/issues/1461
  - src/utils/task-sorting.ts
  - src/web/components/TaskColumn.tsx
  - src/ui/components/board-column.ts
modified_files:
  - src/test/cli-task-list.test.ts
  - src/utils/task-sorting.ts
  - src/core/project-list-queries.ts
  - src/cli.ts
  - src/test/web-tasks-page.test.tsx
  - src/test/web-workspace-overview.test.tsx
  - src/web/i18n/locales/en.ts
  - src/web/i18n/locales/es.ts
  - src/web/i18n/locales/it.ts
  - src/web/i18n/locales/de.ts
  - src/web/i18n/locales/fr.ts
  - src/web/i18n/locales/pt-BR.ts
  - src/web/i18n/locales/zh-CN.ts
  - src/web/i18n/locales/ja.ts
  - src/web/i18n/locales/ko.ts
  - src/web/components/TaskToolbar.tsx
  - src/web/components/TasksPage.tsx
  - src/web/components/TaskList.tsx
  - src/web/lib/lanes.ts
  - src/web/components/Board.tsx
  - src/web/components/TaskColumn.tsx
  - src/core/workspace-board.ts
  - src/web/components/SuperprojectTasksView.tsx
  - src/web/components/WorkspaceBoard.tsx
  - src/test/tui-app-shell.test.ts
  - src/ui/preferences.ts
  - src/ui/task-sort.ts
  - src/ui/app-shell.ts
  - src/ui/footer-content.ts
  - src/ui/components/help-popup.ts
  - src/ui/task-viewer-with-search.ts
  - src/ui/board.ts
  - src/ui/views/workspace-board-cards.ts
  - src/ui/views/workspace-board-view.ts
  - src/test/tui-task-list-order-pty.test.ts
  - CLI-INSTRUCTIONS.md
  - README.md
  - src/web/components/ui/SelectPopover.tsx
  - src/ui/superproject-tui.ts
  - src/ui/views/workspace-board-columns.ts
type: feature
ordinal: 710000
workflow_history:
  - at: '2026-12-28T20:59:53Z'
    status: In Progress
  - at: '2026-12-28T21:22:18Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3, 4], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
People reviewing current work can switch list and board order without rewriting tasks. Share the same date ordering between the CLI, terminal and browser, including workspace columns and milestone lanes.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The CLI task list offers newest and due date ordering for plain and JSON output. Existing ordering and status groups remain the default.
- [x] #2 Browser and TUI lists and boards offer Default order, Newest first, and Due date, earliest first. Each view remembers its choice locally per project or workspace.
- [x] #3 Each status column or milestone lane can show tasks across projects in date order. Missing dates come last, project identity is retained, and new tasks follow the active order.
- [x] #4 Changing the view or returning to default leaves task files and manual order untouched. Existing explicit ordering actions remain available in default order.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Share date comparisons with the existing column actions and add the two CLI sort fields.
2. Apply the same view options to the browser and terminal lists, boards and workspace columns, with local per-view preferences.
3. Keep explicit reordering separate from viewing and preserve selection and status grouping on refresh.
4. Exercise dates, missing dates, workspace interleaving, lanes and saved choices in focused tests and the built CLI. Review and verify before opening the PR.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Confirmed the missing CLI fields and controls before the change. The focused suites passed with 224 CLI, workspace and terminal checks, 17 startup checks, 155 browser checks and 12 interactive terminal checks. Type checking, lint and the compiled build passed.

Verified the compiled CLI with two projects on one workspace board, including a linked milestone. Both interfaces restored separate choices per view and project. The terminal kept the selected task. The browser correctly placed a new task while open, and the menu fit at six widths in all nine languages. Reopening from an empty folder restored the board, date order, lane and search.

Compared task files before and after sorting. No bytes changed. A same-column drop in a date view did nothing. Moving a card to a different status changed only that card. Plain and JSON lists ignored the saved terminal order.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
The list and board now offer Default order, Newest first and Due date, earliest first. Select Sort by in the browser or press Z in the terminal. Workspace columns sort across projects and keep each card in its own project and lane. View choices stay local. The task list CLI accepts --sort newest and --sort due-date.
<!-- SECTION:FINAL_SUMMARY:END -->
