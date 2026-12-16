---
id: BACK-1055
title: Send summary rows to web task lists and read details from the task
status: Done
assignee:
  - '@codex'
created_date: '2026-12-15T22:23:55Z'
updated_date: '2026-12-16T08:08:03Z'
field_updated_at:
  status: '2026-12-16T08:08:03.944Z'
  assignee: '2026-12-16T07:59:16.214Z'
  content: '2026-12-16T08:08:03.944Z'
labels: []
dependencies:
  - BACK-1007
references:
  - src/server/index.ts
  - src/web/lib/api.ts
modified_files:
  - src/test/server-search-endpoint.test.ts
  - src/types/index.ts
  - src/utils/task-questions.ts
  - src/core/task-detail.ts
  - src/web/components/AcceptanceCriteriaProgress.tsx
  - src/server/task-rows.ts
  - src/web/components/TaskCard.tsx
  - src/web/components/OpenQuestionsMark.tsx
  - src/web/components/OverviewPrimitives.tsx
  - src/web/lib/api.ts
  - src/web/lib/use-task-text-search.ts
  - src/web/components/TasksPage.tsx
  - src/web/components/MilestonesPage.tsx
  - src/web/App.tsx
  - src/test/web-tasks-page.test.tsx
type: enhancement
ordinal: 634000
workflow_history:
  - at: '2026-12-15T22:23:57Z'
    status: To Do
  - at: '2026-12-16T07:59:16Z'
    from: To Do
    status: In Progress
  - at: '2026-12-16T08:08:03Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3, 4], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The maintainer decided that a task list holds entries and that details come from reading one task (2026-12-15). After BACK-1007 the browser server no longer sends raw Markdown in lists, but every task and draft row still carries the parsed task body and an absolute file path; in the review playground the body is 38% of a row. The board, lists and search need only what they show, and the task panel can read the full task when it opens. This lands after the web motion work of BACK-920, which changes the same components.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Task and draft rows in the browser server's list, board, search, overview and statistics responses carry only the values the web shows for a row, card or search result.
- [x] #2 No row carries the task body sections or an absolute file path.
- [x] #3 Opening a task or draft in the web reads it in full, and the panel and page show the same content as before.
- [x] #4 The board, task lists, search, statistics and overview show the same records and values as before, and text search still finds tasks by their body text.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Project task collections to list fields, counts and one visible question or summary line. Keep details on single-record reads. Run text search against the full records and return the matched rows in order to the tasks and milestone pages.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Before the fix, the collection test detected bodies and paths. List, board, draft, search, overview and statistics responses now project display values. Search matches full text on the server for live rows and locally for a published site. Detail requests still read full Markdown. Cleared stale search state after review. Verified 183 focused checks, 182 follow-up checks including both search modes, types, Biome and hygiene.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Before the fix, the collection test detected bodies and paths. List, board, draft, search, overview and statistics responses now project display values. Search matches full text on the server for live rows and locally for a published site. Detail requests still read full Markdown. Cleared stale search state after review. Verified 183 focused checks, 182 follow-up checks including both search modes, types, Biome and hygiene.
<!-- SECTION:FINAL_SUMMARY:END -->
