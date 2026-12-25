---
id: BACK-1142
title: Show large projects in the browser instead of a loading error
status: Done
assignee:
  - '@claude'
created_date: '2026-12-25T15:00:09Z'
updated_date: '2026-12-25T16:58:22Z'
field_updated_at:
  status: '2026-12-25T16:55:54.734Z'
  content: '2026-12-25T16:58:22.376Z'
labels: []
dependencies: []
references:
  - https://github.com/MrLesk/Backlog.md/issues/1410
  - src/core/search-service.ts
  - src/core/backlog.ts
modified_files:
  - src/core/search-service.ts
  - src/test/search-service.test.ts
priority: medium
type: bug
ordinal: 696000
workflow_history:
  - at: '2026-12-25T15:00:15Z'
    status: To Do
  - at: '2026-12-25T15:07:08Z'
    from: To Do
    status: In Progress
  - at: '2026-12-25T16:10:42Z'
    checked: {ac: [2, 3, 4], dod: [1, 2, 3]}
  - at: '2026-12-25T16:55:54Z'
    from: In Progress
    status: Done
    checked: {ac: [1]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
In a very large project the browser shows "Failed to load navigation" and "Failed to load overview" instead of the tasks. Retry does not help. Issue 1410 reports it for 6,747 tasks with 259 MB of task text, 413 documents and 12 decisions.

The page asks the server for the list of all tasks, documents and decisions, without a search text. For every such request the server still prepares a text search over the full text of every task and then does not use it. The browser gives up after 10 seconds and asks again up to three times. Each retry starts the same work again while the server still works on the last one, so other requests wait too.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The browser opens a generated project of the reported size and shows its sidebar, Overview and tasks
- [x] #2 A request for all records without a search text prepares no text search
- [x] #3 A text search still finds words that appear only in the body of a task, a document or a decision
- [x] #4 Filters, limits, result order and match scores stay the same in the CLI, the terminal UI, the browser and the static export
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Add one check to src/test/search-service.test.ts. A search without a text must not read the body of a record. A text search must still find a word that is only in the body of a task, a document or a decision. Run it first on the current code, where it must fail.
2. Change SearchIndex in src/core/search-service.ts. The constructor only keeps the records. The first text query builds the searchable text and the Fuse index. createTaskSearchIndex in src/utils/task-search.ts already works this way for task lists.
3. Leave the callers as they are. Core.searchRecords, SearchService and the static export all use SearchIndex, so they get the change without new code. searchRecords keeps reading documents and decisions across Git branches.
4. Compare the results before and after. Run the same text queries, filters, types and limits over one project with tasks, documents and decisions, through the CLI query, the live search service, the browser route and the static export. The JSON must be identical.
5. Measure every step of the first load before and after. Use a small project for repeated runs and the reported size once at the end. Compare the result with the 10 second limit and the retries of the browser. If the limit is still too short, report the numbers and change nothing else.
6. Run the type check, Biome, the focused tests, the full test run and Code Hygiene. Review the change and record the evidence.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
SearchIndex only keeps the records when it is created. The first text query reads their bodies and prepares the Fuse index. A search without a text only walks and filters the records. createTaskSearchIndex works the same way for task lists.

The callers did not change. Core.searchRecords, SearchService and the static export all use SearchIndex. In the live store a change event no longer prepares the text of all records. The next text query does it.

Issue 1410 suggests using the cached index of the live store for all record types. That would hide documents and decisions of other Git branches, because the live store reads both only from the working copy (src/core/content-store.ts). The longer time limit and the warm-up at the start were not needed.

**Criterion 1.** A compiled binary with this change and one of the unchanged main opened a generated project of the reported size in Chrome, one right after the other, at a load average of about 36. The unchanged main shows "Failed to load navigation" and "Failed to load overview" after 48.2 s. With this change the sidebar with the count 6747 and the Overview appear after 3.6 s, and the task board shows its cards 2.2 s after the click on Tasks. On the very first page load after the server start, the list of all records needs 3.8 of its 10 s and the Overview 3.8 s. The browser repeats no request. A second run with the final code on the same Mac, at a load average of about 54, showed the sidebar after 2.7 s and the Overview after 5.4 s, again without a repeated request.

**Criterion 2.** The new check in src/test/search-service.test.ts counts how often the body of a record is read. A search without a text reads no body. Without this change the check fails with 8 reads. It also fails when the constructor prepares the text.

**Criterion 3.** The same check finds a word that is only in the body of a task, a document and a decision. It fails when one of these bodies is left out. src/test/server-search-endpoint.test.ts covers the browser route.

**Criterion 4.** 12,895 searches give the same results as main: the same records, order, scores and match ranges. Only the order of the keys inside a result is different. The searches use text queries, filters, types and limits over a generated Git project with two branches. They go through the search of the command line, the live search, the browser route and the static export. 22 commands print identical output. The interactive terminal search test in src/test/tui-task-list-order-pty.test.ts passes.

**Measurements.** Processor time and memory for the generated project of the reported size: 6,747 tasks with 264 MB and 413 documents. One run each, one right after the other.

| | Before | After |
| --- | --- | --- |
| Prepare the text search for a request without a text | 3.8 s | 0 s |
| First request for all records | 6.9 s | 3.0 s |
| Later request for all records | 4.5 s | 1.9 s |
| Memory after the first request | 3.8 GB | 1.4 GB |

A much busier computer can still reach the 10 s limit, because the waiting time grows with its load.

One text search in this project still needs about 6 s of processor time, and about 10 s when it also prepares the text. The total is about the same as before.

**Checks.** bun run check:types and bun run check pass, and so do 319 tests in 13 test files that cover the search. Code Hygiene 0.8.0 finds nothing in the two changed files. A full test run on the busy Mac, before the last clean-up of the result objects, had 2,172 passed and 23 failed tests. 22 of them are in cli-draft-edit, cli-launcher, cli-milestone-management, cli-records-2-0, server-tasks-spa-fallback, tui-workspace-records-pty and workspace-list, and each of these files passes when it runs alone. The last one is scripts/update-nix.test.cjs. It needs npm 12.2.0 and this Mac has 11.21.3.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Very large projects open in the browser again. The page lists all records without a search text, and the server no longer prepares a text search for that. SearchIndex now reads the bodies of the records on the first text query.

In a generated project of the reported size Chrome shows the sidebar and the Overview after 3.6 s, instead of two error messages after 48.2 s. Text searches, filters and limits give the same results as before in the CLI, the terminal UI, the browser and the static export. A new test fails if a search without a text reads a body again.

A text search in such a project is as slow as before.
<!-- SECTION:FINAL_SUMMARY:END -->
