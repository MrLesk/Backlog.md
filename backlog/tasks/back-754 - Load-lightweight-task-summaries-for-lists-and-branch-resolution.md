---
id: BACK-754
title: Load lightweight task summaries for lists and branch resolution
status: Done
assignee:
  - '@codex'
created_date: '2026-10-11T20:02:00Z'
updated_date: '2026-12-20T23:29:29Z'
field_updated_at:
  status: '2026-12-20T23:29:29.635Z'
  assignee: '2026-12-20T22:07:51.471Z'
  content: '2026-12-20T23:29:29.635Z'
labels: []
dependencies:
  - BACK-719
references:
  - src/file-system/operations.ts
  - content-store
  - src/markdown/parser.ts
  - src/core/task-fields.ts
modified_files:
  - src/test/task-field-history.test.ts
  - src/types/index.ts
  - src/markdown/task-body.ts
  - src/markdown/parser.ts
  - src/file-system/operations.ts
  - src/test/filesystem-task-cache.test.ts
  - src/core/task-loader.ts
  - src/core/task-fields.ts
  - src/core/task-identity-index.ts
  - src/core/task-detail.ts
  - src/utils/task-search.ts
  - src/core/statistics-loader.ts
  - src/server/browser-export.ts
  - src/ui/task-viewer-with-search.ts
  - src/ui/views/overview-view.ts
  - src/ui/superproject-overview-model.ts
  - src/ui/superproject-tui.ts
  - src/markdown/structured-sections.ts
  - src/server/task-rows.ts
  - src/core/content-store.ts
  - src/utils/task-sorting.ts
  - src/utils/task-watcher.ts
  - src/core/backlog.ts
  - src/core/task-completion.ts
  - src/formatters/json-output.ts
  - src/ui/acceptance-criteria-progress.ts
  - src/server/groma-plugin.ts
  - src/test/cli-decision-archive.test.ts
  - src/test/cli-doc-restore-delete.test.ts
  - src/test/content-store.test.ts
  - src/ui/board.ts
  - scripts/benchmark-task-loading.ts
priority: high
type: enhancement
ordinal: 372000
workflow_history:
  - at: '2026-12-20T22:07:51Z'
    from: To Do
    status: In Progress
  - at: '2026-12-20T23:29:29Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3, 4, 5], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
A fresh v2.0.3 CLI process interprets every Markdown section to build a list. A list needs task metadata, checklist progress and feedback state. Keep those in the existing in-memory store and read the rest on demand. Branch history still needs to compare normalized Markdown bodies when selecting the content of a task. Keep Markdown as the only stored copy.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Ordinary task lists and boards use lightweight records, with the progress and feedback fields they display. Verify that listing tasks skips full detail parsing.
- [x] #2 Read the current files, including untracked files, same-size edits with restored timestamps, additions, renames and deletions. Preserve filesystem-only, Git, worktree and symlink behavior.
- [x] #3 Keep branch settings, identity errors, completed and archived tasks, and existing field selection including normalized body changes. Do not write a persistent cache.
- [x] #4 Keep plain and JSON list, view and full-text search results. Load searchable body text when requested.
- [x] #5 Compare repeat task list --plain times with v2.0.3 on the same 10,000-task checkout. Record timings and any gap to the 5× goal.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes
- [x] #2 bun run check passes
- [x] #3 bun run test or relevant focused tests pass
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Split summary and detail parsing in the shared Markdown reader. Keep current file reads, validation and in-memory reuse.
2. Use summaries in the store and for branch comparisons, preserving the normalized body and revision. Read details only for consumers that need them.
3. Verify lists, boards, feedback, search and branch resolution against current behavior. Count full parses and time the compiled CLI against v2.0.3.
4. Review the change before moving single-task commands to the summary path in BACK-755.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
The October prototype skipped untracked files. Current v2 reads may include other branches and worktrees. It has separate completed and archived folders. The existing per-process cache avoids reparsing within a long-running process, but fresh CLI commands each parsed all 10,000 tasks in the v2.0.2 baseline.

Baseline on 2026-12-20, commit 27191831 (v2.0.3), Bun 1.5.0 native build on macOS ARM64. Generated 10,000 tracked, active tasks with metadata, a description, three criteria and a plan. Branch and remote reads were off to isolate local work. Median of five fresh processes after warm-up was 994 ms for task list --plain and 941 ms for task view BACK-5000 --plain. Separate instrumentation found one full read on view, three on edit, four on archive and five on demote. Final comparisons should alternate builds on the same checkout.

After reviewing the v2 measurements, we replaced the proposed persistent cache with in-memory summaries. This avoids a second copy of task text on disk. A fresh command still reads files and parses metadata. Branch resolution compares content separately from status, assignees and labels.

Compiled native CLIs on an Apple M5, Bun 1.5.0, same 10,000-task Git checkout as above. Ran nine alternating fresh processes per build after a warm-up, with other branches and remotes off. Median task list --plain (50 rows) fell from 722.20 ms in v2.0.3 to 198.24 ms, a 3.64× speedup. The 5× goal would need 144.44 ms. Fresh commands still read and validate every Markdown file. The default list parsed 50 checklists, no other body sections on this fixture. A count parsed no checklists. Task view read one full body.

Compared all 1,095 task files in v2.0.3 for plain and JSON list rows, browser rows, complete details and searchable text. Field selection matched for 1,155 historical versions across 450 commits. The 10-branch benchmark matched all 370 core records and 320 web rows with the same Git command counts. The benchmark now reads descriptions after the list timer stops so the comparison still checks them. The 22 CLI output comparisons and 88 identity, lifecycle and error comparisons matched v2.0.3.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Kept Markdown as the only stored task data. The in-memory store reads summaries, validates feedback and keeps the original body for branch comparisons. It expands checklists for displayed rows, details for selected tasks and searchable text for full-text queries. Type and lint checks passed. The full CI test runner passed 1,770 tests plus 294 browser tests, with 13 skips. The separate interactive suite passed 12 tests. Confirmed on-demand single-project and workspace previews. The list is 3.64× faster on this fixture, below 5×.
<!-- SECTION:FINAL_SUMMARY:END -->
