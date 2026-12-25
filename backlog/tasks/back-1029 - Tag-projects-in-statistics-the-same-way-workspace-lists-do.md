---
id: BACK-1029
title: Tag projects in statistics the same way workspace lists do
status: Done
assignee:
  - '@codex'
created_date: '2026-12-15T22:23:10Z'
updated_date: '2026-12-16T07:39:48Z'
field_updated_at:
  status: '2026-12-16T07:39:48.046Z'
  assignee: '2026-12-16T07:38:42.635Z'
  content: '2026-12-16T07:39:48.046Z'
labels: []
dependencies:
  - BACK-1026
references:
  - src/formatters/statistics-plain-text.ts
  - src/core/statistics.ts
modified_files:
  - src/test/workspace-list.test.ts
  - src/commands/statistics.ts
  - src/formatters/statistics-plain-text.ts
type: bug
ordinal: 608000
workflow_history:
  - at: '2026-12-15T22:23:12Z'
    status: To Do
  - at: '2026-12-16T07:38:42Z'
    from: To Do
    status: In Progress
  - at: '2026-12-16T07:39:48Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3, 4, 5], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
backlog statistics --plain at a workspace root tags a nested project's tasks [commerce/checkout-api] and its decisions [checkout-api], and leaves the root's records untagged. So two lines read 'decision-1', one with a tag and one without. Under --project commerce, commerce's own records are untagged and the children are tagged relative to commerce. A reader cannot tell the records apart or copy a tag into --project.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 In a workspace statistics report, every task, decision, draft and file-collision line tags its project the way task list does.
- [x] #2 The workspace's own records are tagged [.], and a nested project's tasks, decisions and drafts all carry its full path, such as [commerce/checkout-api].
- [x] #3 With --project <parent>, the parent's own records carry the parent's key, the other tags match the unscoped report, and the JSON names the parent by its key instead of '.'.
- [x] #4 A single-project report, including one run with --project ., has no project tags.
- [x] #5 File keys in overlap lines keep their project:path form.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Pass the selected parent to the existing workspace statistics loader and use the portfolio tree paths for every action-queue tag. Exercise nested, root and single-project output.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
The CLI reuses the workspace statistics loader with the selected parent. Action lines use portfolio paths, with [.] for root records. File keys stay unchanged. Verified nested and single-project output in 53 workspace, server, core and CLI statistics checks plus types and Biome.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
The CLI reuses the workspace statistics loader with the selected parent. Action lines use portfolio paths, with [.] for root records. File keys stay unchanged. Verified nested and single-project output in 53 workspace, server, core and CLI statistics checks plus types and Biome.
<!-- SECTION:FINAL_SUMMARY:END -->
