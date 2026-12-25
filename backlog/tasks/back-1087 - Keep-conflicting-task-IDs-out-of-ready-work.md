---
id: BACK-1087
title: Keep conflicting task IDs out of ready work
status: Done
assignee:
  - '@codex'
created_date: '2026-12-19T00:09:32Z'
updated_date: '2026-12-19T00:22:58Z'
field_updated_at:
  content: '2026-12-19T00:22:58.879Z'
  status: '2026-12-19T00:22:58.878Z'
labels: []
dependencies: []
references:
  - https://github.com/MrLesk/Backlog.md/issues/1345
  - src/utils/readiness.ts
  - src/core/task-detail.ts
modified_files:
  - src/test/shared-branch-task-loader.test.ts
  - src/utils/readiness.ts
  - src/core/task-detail.ts
  - src/core/statistics-tasks.ts
  - src/utils/duplicate-detection.ts
  - src/cli.ts
  - src/ui/unified-view.ts
  - src/ui/task-viewer-with-search.ts
  - src/web/components/DuplicateIdWarning.tsx
  - src/web/components/Layout.tsx
priority: high
type: bug
ordinal: 666000
workflow_history:
  - at: '2026-12-19T00:09:34Z'
    status: In Progress
  - at: '2026-12-19T00:22:58Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Two independent clones can create distinct tasks with the same ID. After fetching, a task can be listed as ready even though opening or editing it is refused. Make conflicts apparent wherever work is selected.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 An ID claimed by different tasks is never suggested as ready in CLI or browser listings, including when a branch supplies the displayed task.
- [x] #2 Readers see a conflict indication with a way to diagnose it. Existing safe handling of edits, dependencies and independent projects is preserved.
- [x] #3 Regression coverage uses independently created tasks and checks normal tasks still appear.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Follow the shared identity index through readiness, lists and the web task rows.
2. Reproduce the conflicting recommendation, use the existing ambiguity result and show an actionable warning.
3. Check scoped tests and run the compiled CLI and browser against conflicting clones.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Reproduced with two independent clones plus a clean follow-up task. The new regression failed before the fix. Verified the compiled CLI, search and interactive Ready filter, then Chrome Overview, Board and List. Only the unrelated TASK-2 was offered. The CLI warning stays on stderr.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Readiness, Flow and statistics now consult the same ID index. CLI, terminal and browser readers see the disputed ID and a backlog doctor hint. 186 focused tests and 52 browser tests passed, plus types, Biome, compiled build and code hygiene. Independent clones can still allocate the same number until they share history.
<!-- SECTION:FINAL_SUMMARY:END -->
