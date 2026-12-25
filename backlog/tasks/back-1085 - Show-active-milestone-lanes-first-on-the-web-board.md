---
id: BACK-1085
title: Show active milestone lanes first on the web board
status: Done
assignee:
  - '@codex'
created_date: '2026-12-18T17:49:15Z'
updated_date: '2026-12-18T18:04:10Z'
field_updated_at:
  content: '2026-12-18T18:04:10.879Z'
  status: '2026-12-18T18:04:10.879Z'
labels: []
dependencies: []
references:
  - https://github.com/MrLesk/Backlog.md/issues/1344
  - kanban-board
  - milestones-page
modified_files:
  - src/test/web-tasks-page.test.tsx
  - src/test/web-board-batch-move.test.tsx
  - src/web/i18n/locales/en.ts
  - src/web/i18n/locales/de.ts
  - src/web/i18n/locales/es.ts
  - src/web/i18n/locales/fr.ts
  - src/web/i18n/locales/it.ts
  - src/web/i18n/locales/ja.ts
  - src/web/i18n/locales/ko.ts
  - src/web/i18n/locales/pt-BR.ts
  - src/web/i18n/locales/zh-CN.ts
  - src/web/components/MilestonesPage.tsx
  - src/web/lib/lanes.ts
  - src/web/components/TasksPage.tsx
  - src/web/lib/use-milestone-lanes.ts
  - src/web/components/Board.tsx
  - src/web/components/MilestoneProgress.tsx
  - src/web/components/TaskColumn.tsx
type: enhancement
ordinal: 664000
workflow_history:
  - at: '2026-12-18T17:49:17Z'
    status: In Progress
  - at: '2026-12-18T18:04:10Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3, 4, 5], dod: [1, 2, 3, 4]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Teams keep Done cards for the milestone history. On each visit to the board, older work pushes active milestones off screen. Closed lanes can hide search results and reopened tasks. Filtering can also make an active milestone look complete.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Milestone lanes keep active work first and group completed milestones under one keyboard-accessible count. Preserve lane order within each group and the No milestone lane.
- [x] #2 Search and filters reveal matching cards temporarily. Clearing restores manual folds. A direct milestone link shows its name and cards.
- [x] #3 Board and Milestones use full milestone progress and the configured final status regardless of filters.
- [x] #4 A newly completed lane stays in place for this visit. Reopened milestones return to active work with cards visible.
- [x] #5 Collapsed work stays out of bulk moves. Existing board views, card moves and milestone history keep working.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
- [x] #4 Check the release scenario in Chrome, including keyboard, search and live changes.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Cover the reported board flow, live status transitions and filtered progress with the existing browser tests.
2. Group lanes using the full milestone counts, keep the visible cards separate and use temporary folds for filters. Reuse the existing completion rule and labels.
3. Keep newly finished work in place until the next board visit, reopen active work and prune hidden selections. Keep the Milestones summary independent of search.
4. Check types, lint, focused tests and a live sample project in Chrome. Review the final change and verify CI.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Reproduced #1344 in an isolated project with 16 tasks and eight milestones. At 1512 × 862 in Chrome the first active lane moved from y=2546 to y=179. Searching for email reveals all four matches and keeps Returns and refunds at 33% on the board and Milestones.

Checked Enter, Space, a drag of the last open card, reload, a live CLI reopen, and keyboard focus following that lane. At 390 px the matching Done card and quick add are reachable without horizontal scrolling. Scoped tests also cover the configured final status, direct links, manual folds and selection pruning.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
The web board shows active work first and groups completed milestones below it. Finishing the last task keeps the lane in place until the next visit. Reopening work reveals the lane immediately. Search and filters temporarily show matches without changing milestone progress or saved task data. The build, type check, Biome, 130 browser tests and 10 lane tests passed.
<!-- SECTION:FINAL_SUMMARY:END -->
