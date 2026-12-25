---
id: BACK-1007
title: Leave raw Markdown out of the task lists the browser server returns
status: Done
assignee:
  - '@claude'
created_date: '2026-12-15T21:52:23Z'
updated_date: '2026-12-15T22:56:19Z'
field_updated_at:
  status: '2026-12-15T22:12:33.364Z'
  assignee: '2026-12-15T22:00:03.572Z'
  content: '2026-12-15T22:56:19.082Z'
labels: []
dependencies: []
references:
  - src/server/index.ts
modified_files:
  - src/server/task-rows.ts
  - src/server/project.ts
  - src/server/index.ts
  - src/web/lib/api.ts
  - src/web/App.tsx
  - src/utils/browser-task-list.ts
  - src/test/web-search-dialog.test.tsx
  - src/test/web-task-detail-deeplink.test.tsx
  - src/test/server-search-endpoint.test.ts
  - src/test/server-duplicate-repair.test.ts
  - src/test/cli-and-workspace-statistics.test.ts
type: enhancement
ordinal: 586000
workflow_history:
  - at: '2026-12-15T21:52:24Z'
    status: To Do
  - at: '2026-12-15T22:00:03Z'
    from: To Do
    status: In Progress
  - at: '2026-12-15T22:12:27Z'
    checked: {ac: [1, 2, 3, 4], dod: [1, 2, 3]}
  - at: '2026-12-15T22:12:33Z'
    from: In Progress
    status: Done
  - at: '2026-12-15T22:32:44Z'
    checked: {ac: [1]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
A task list holds summaries; details come from reading one task (maintainer decision, 2026-12-15). Since BACK-982 the web client asks the browser server for list rows without the raw Markdown body (`taskFields=parsed`), but the list endpoints still return each task's whole file in `rawContent` to any request that leaves the parameter out. Every new screen or caller that forgets it receives the complete Markdown of every task in the list, and the rule depends on each caller remembering a parameter.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 No task or draft entry in a list or search response from the browser server contains `rawContent`, whether or not the request names `taskFields`.
- [x] #2 Reading a single task or draft still returns its complete content.
- [x] #3 The web board, task lists and search show the same tasks and fields as before.
- [x] #4 No caller in this repository reads `rawContent` from a list response.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Every browser server response that carries several tasks or drafts returns each as a row without rawContent, with no request parameter: GET /api/tasks, GET /api/drafts, task results of GET /api/search, GET /api/overview?records=true, the board results of POST /api/tasks/reorder and /api/tasks/move, the duplicate groups of /api/tasks/duplicates, and the example task lists in project, workspace and scoped statistics. One-task reads (/api/tasks/:id, /api/task/:id) and create and update responses keep the full task.
2. Move the row function from src/utils/browser-task-list.ts to the server (src/server/task-rows.ts) as the one owner. Remove taskFields (TASK_LIST_PARAMS, requestsParsedTasks) from the server and the web API client, and the client-side strip in App.tsx, since the server always sends rows.
3. Groma reads Backlog through the CLI and the internal groma-work route, which already returns summaries; no change there.
4. Extend the BACK-982 server test to read each collection without taskFields and assert no task row has rawContent while one-task reads keep it; cover reorder, move, statistics and duplicates. Update the two web tests that assert request URLs.
5. Run check:types, check, focused and full tests, codehygiene.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Routes that carry several tasks or drafts: GET /api/tasks, GET /api/drafts, task results of GET /api/search, GET /api/overview?records=true (tasks and drafts), POST /api/tasks/reorder and /api/tasks/move (board results), GET and POST /api/tasks/duplicates (duplicate groups), and the recent-activity and project-health task lists of project, workspace and scoped statistics. All now return rows through taskRow in src/server/task-rows.ts. Documents and decisions in search and overview keep rawContent: it is their content, not a second copy (BACK-982 kept them on purpose).
Callers: the web client reads task rawContent nowhere (only documents, decisions and milestones). The benchmark script reads /api/tasks for timing only. Groma reads Backlog through `task list --json` and `task view` and, embedded in the browser, through /api/internal/groma-work, which already returns summaries; it calls none of these endpoints.
The new server test failed before the change, naming all eight collections that carried rawContent, and passes after it. The duplicate-repair assertion failed the same way. On a copy of the review playground (7 projects) the server returned no task rawContent on any collection route; one-task reads of STORE-3 and DRAFT-1 kept it. Board, drafts with a draft detail, statistics and the workspace Overview rendered in the browser pane with no console errors.
Checks: check:types, biome check, 35 focused server tests plus 96 related server and 164 web tests, full bun run test (1889 pass, 3 known environment-only failures in scripts/update-nix.test.cjs). codehygiene: new file clean, no findings on changed lines.

Review rounds: each statistics task list has its own check. server-search-endpoint.test.ts covers projectHealth.staleTasks and projectHealth.blockedTasks of the project statistics route; its fixture tasks are old and one waits on another, so its recent-activity lists are empty. cli-and-workspace-statistics.test.ts covers recentActivity.created and recentActivity.updated of the workspace and scoped statistics routes; that fixture creates its tasks and edits one during the run, with no fixed dates. Dropping the row mapping from any one of the four lists fails the test that covers it and names the list; dropping statisticsWithTaskRows from either workspace route fails too. POST /api/tasks/duplicates is covered by a test that stubs the Core repair result, because a successful repair always answers with no remaining groups (a repair that leaves duplicates rolls back and fails); that test failed without duplicateGroupRows on the POST. BrowserProject.routes() and BacklogServer.routes() point to src/server/task-rows.ts. Criterion 1 now names task and draft entries, since documents and decisions keep their content.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Every browser server response that carries several tasks or drafts now sends them as rows without rawContent, whatever the request asks: task and draft lists, search, the project overview, board reorder and move results, duplicate-ID groups and the task lists inside statistics. One-task reads and create and update responses keep the full task. The row rule lives in src/server/task-rows.ts. The taskFields request parameter from BACK-982 is gone from the server and the web client, and the web no longer strips board results itself, so no caller has to remember anything.
Verified with a server test that fails on the old code and passes now, the existing server and web tests, the full suite (only the three known update-nix environment failures), and a browser walk on a playground copy. Documents and decisions keep their bodies in search and overview; the parsed task body and filePath in rows are unchanged (separate design question).
<!-- SECTION:FINAL_SUMMARY:END -->
