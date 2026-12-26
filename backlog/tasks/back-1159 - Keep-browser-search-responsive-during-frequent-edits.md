---
id: BACK-1159
title: Keep browser search responsive during frequent edits
status: Done
assignee:
  - '@codex'
created_date: '2026-12-26T18:49:03Z'
updated_date: '2026-12-26T19:13:52Z'
field_updated_at:
  status: '2026-12-26T19:13:52.512Z'
  content: '2026-12-26T19:13:52.512Z'
labels: []
dependencies: []
references:
  - https://github.com/MrLesk/Backlog.md/issues/1413
  - https://github.com/MrLesk/Backlog.md/issues/1418
modified_files:
  - src/core/content-store.ts
  - src/core/search-service.ts
  - src/server/project.ts
  - src/test/server-search-endpoint.test.ts
  - src/test/web-task-detail-deeplink.test.tsx
  - src/web/App.tsx
  - src/file-system/operations.ts
  - src/test/task-watcher.test.ts
type: bug
ordinal: 700000
workflow_history:
  - at: '2026-12-26T18:49:07Z'
    status: In Progress
  - at: '2026-12-26T19:05:42Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3], dod: [1, 2, 3]}
  - at: '2026-12-26T19:11:39Z'
    from: Done
    status: In Progress
  - at: '2026-12-26T19:13:52Z'
    from: In Progress
    status: Done
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Frequent changes to a large project must not repeatedly rebuild the whole index or queue browser requests. Keep search results current as Markdown changes.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 A burst of project updates cannot start overlapping full browser refreshes. The last change is visible.
- [x] #2 Task and document edits reuse unaffected search work. Browser reads do not repeatedly rescan the entire working copy for every event.
- [x] #3 Warm CLI reads still reconcile missed writes. Verify freshness, search results and response times under active edits.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Compare the reports with current main and measure the active browser path on an isolated store. Reuse unchanged entries and batch refreshes at the layer that owns them. Check query, readiness and watcher behavior.

The watched snapshot must also include the first change behind a link. Track the existing document tree, including empty folders. Recheck only the affected collection when directory membership changes.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Reproduced overlapping browser reads and unnecessary scans. All 241 scoped tests passed, including change broadcasts, document refresh, dependency readiness, CLI reconciliation and branch updates. Types, Biome, build and Code Hygiene review passed. In a local project with 6,000 tasks and 400 documents, warm search after an edit dropped from 146–185 ms to 32–46 ms. All 20 edits and the changed document appeared after a burst.

Two linked document regressions failed before the watcher change. A new file in an empty subfolder and its first in-place edit now reach the store. A directory change refreshes only that collection's tracked paths. All 272 focused tests, types, Biome, build and Code Hygiene review passed. A second 6,000-task run took 40–59 ms after edits and showed all 20 edits and the changed document.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
The browser reads the watched snapshot on a full refresh and schedules one follow-up for changes that arrive during a request. Unchanged task summaries and library records are reused. Filtered searches and CLI reads still check the working copy.
<!-- SECTION:FINAL_SUMMARY:END -->
