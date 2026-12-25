---
id: BACK-1092
title: Skip task section readers when the Markdown body is empty
status: Done
assignee:
  - '@codex'
created_date: '2026-12-19T05:57:09Z'
updated_date: '2026-12-19T06:01:16Z'
field_updated_at:
  status: '2026-12-19T06:01:16.282Z'
  content: '2026-12-19T06:01:16.282Z'
labels: []
dependencies: []
references:
  - https://github.com/MrLesk/Backlog.md/issues/1346
  - markdown
modified_files:
  - src/test/markdown.test.ts
  - src/markdown/parser.ts
type: enhancement
ordinal: 670000
workflow_history:
  - at: '2026-12-19T05:57:11Z'
    status: To Do
  - at: '2026-12-19T05:57:47Z'
    from: To Do
    status: In Progress
  - at: '2026-12-19T06:01:16Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Backlog scans for checklists, comments, questions and text sections even when there is no body to read. This slows down title-only task lists and workspace link checks, which parse just the header. Preserve the existing task data and revision while avoiding that work.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Empty, whitespace-only and header-only task bodies skip all section readers in the shared parser.
- [x] #2 Task metadata, revision, empty field values and populated sections retain their current meaning, including questions and comments.
- [x] #3 Verify the compiled CLI against both title-only tasks and tasks with content, and check workspace link updates.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Measure the existing parser on title-only tasks, populated tasks and header reads during workspace moves.
2. Use one empty-body check after Markdown normalization in the shared task parser. Preserve file revisions, metadata validation and fresh collections on every read.
3. Compare task objects with the unmodified parser, verify compiled CLI output and timings and run the affected tests, type checker and Biome.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Before the change all five task body readers ran on empty input, a header, and headers with trailing whitespace. A separate call counter verified zero calls in all four cases after the change and one call per reader for a task with text.

Compared all fields and keys with the original parser on 1,103 task and draft files from commit 8261b337, then on their headers and on headers followed by whitespace. All 3,309 comparisons matched, including revisions. Malformed YAML, dependencies and questions still reported the same errors.

Bun 1.5.0 on macOS ARM64, compiled binaries, ten alternating runs per build. Median task list --plain time for 1,654 title-only tasks fell from 67.8 ms to 43.1 ms. The same number of tasks with descriptions stayed near 73 ms. The 278 active tasks from the snapshot stayed near 49 ms. Plain and JSON output matched byte for byte. Promoting one document with 1,654 candidate links took 94.8 ms vs 112.9 ms over six runs per build. Only the matching link changed.

338 focused tests across 12 files passed. Type checking and Biome passed. Code hygiene reported no findings in the changed lines.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Backlog now skips all task body readers when the Markdown body is empty. Header validation and revision tracking still run, and each read produces independent lists. This speeds up title-only tasks and link checks during document and decision moves without changing task data.
<!-- SECTION:FINAL_SUMMARY:END -->
