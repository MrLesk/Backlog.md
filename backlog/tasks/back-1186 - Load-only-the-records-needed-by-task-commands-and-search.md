---
id: BACK-1186
title: Load only the records needed by task commands and search
status: Done
assignee:
  - '@codex'
created_date: '2027-01-02T18:43:35Z'
updated_date: '2027-01-02T19:11:35Z'
field_updated_at:
  content: '2027-01-02T19:11:35.520Z'
  status: '2027-01-02T19:11:35.520Z'
labels: []
dependencies: []
references:
  - https://github.com/MrLesk/Backlog.md/issues/1481
  - src/core/backlog.ts
  - src/core/content-store.ts
  - src/core/content-reader.ts
  - src/core/task-detail.ts
modified_files:
  - src/test/task-field-history.test.ts
  - src/test/workspace-list.test.ts
  - src/core/content-store.ts
  - src/core/content-reader.ts
  - src/core/backlog.ts
  - src/cli.ts
  - src/ui/unified-view.ts
  - src/core/task-detail.ts
  - src/test/content-store.test.ts
type: bug
ordinal: 715000
workflow_history:
  - at: '2027-01-02T18:43:36Z'
    author: '@codex'
    status: In Progress
  - at: '2027-01-02T19:11:35Z'
    author: '@codex'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3, 4, 5], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Each invocation of task list or task view can parse every document to initialize a shared store, even for one unlinked task. Mixed search then reads the library a second time. In a current, fully migrated project with ten plain documents, the three commands read ten, ten and twenty documents respectively. Keep the Markdown title optimization in its own change.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 In a current project, plain and JSON task lists, unlinked task views and task-only search read no documents or decisions. The same holds for each project in a workspace.
- [x] #2 Search loads the requested record types without a second scan of the same local documents for task initialization. Linked details still resolve their documents and decisions from the correct checkout.
- [x] #3 Task identity, warnings, readiness, filters, ordering and branch and worktree visibility are preserved. Live browser, terminal and watch sessions still receive the records and updates they need.
- [x] #4 Regression tests count reads on isolated fixtures. Record the before and after results for the 200-document example from issue 1481 separately from any title parsing changes.
- [x] #5 Single-type document and decision lists and searches skip the other record type. Mixed searches preserve result ranking and visibility.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Exercise the shared Core entry points against isolated project and workspace fixtures. Count the records read for each command and check the returned rows alongside those counts.
2. Let task reads initialize just the task snapshot. Reuse the existing loader, identity index, refresh rules and cross-branch resolution. Explicit full-store consumers and live sessions still initialize the complete view, including when a task was read first.
3. Keep document and decision selection in the library reader. Request only the types needed for lists and searches and resolve linked task details from the right source. A mixed search reads its library once. Leave the Markdown parser unchanged.
4. Check output, duplicate handling, linked details, worktrees, transitions to live sessions and watch updates. Compare the issue fixture, run the required checks and complete the architecture reviews. Handle document title extraction in BACK-1187 as a separate PR.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Before changes, one local task with ten documents and ten decisions caused task list, unlinked task view and task-only search to read all ten of each. Document-only and decision-only queries did the same. Mixed search read twenty of each. With 200 documents the published 2.2.0 task list took a median 1.55 s without YAML titles and 0.065 s with titles on Apple Silicon.

With 200 plain documents of 18 KB each and zero decisions, a decision-only search on the published 2.2.0 binary took 2.111 s without YAML titles and 0.136 s with them. A document list took a median 1.692 s and 0.085 s respectively across two runs. Keep the fixture constant and use read counts for correctness, since timings vary by machine.

Six read-count scenarios reproduced the extra scans before the fix. On the source CLI, plain and JSON task list and unlinked view, plus task-only search, read zero documents and decisions across a single project and a two-project workspace. With ten of each kind per project, typed search and lists read only the requested ten, and mixed search read each ten once.

In a paired run on Apple Silicon with one task and 200 documents of 18 KB, median times over three runs without YAML titles fell from 1.664 s to 0.069 s for task list, 1.684 s to 0.070 s for task view, 1.655 s to 0.070 s for task-only search, and 3.596 s to 1.839 s for mixed search. With titles, those commands took 0.067 s, 0.068 s, 0.070 s and 0.146 s after the change. All compared output matched the published 2.2.0 binary. Mixed search still parses the requested documents. BACK-1187 addresses that cost.

A cold review found a refresh race during full initialization after a task read. The new test reproduced a stale title. The upgrade now publishes only the missing collections and lets the pending task refresh keep its result. The complexity review also kept checkout-specific link reads from retaining old Git blobs across requests.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Task reads request tasks from the shared store. Full reads and live sessions still load all collections. Library queries select the required folders on disk and in Git, including links at their original revision. The full local test run passed with 2,377 tests and 14 skips. After the refresh fix, 139 focused tests passed, followed by 10 checks of branch reads and project changes after review. Types, lint, formatting, build and both reviews passed.
<!-- SECTION:FINAL_SUMMARY:END -->
