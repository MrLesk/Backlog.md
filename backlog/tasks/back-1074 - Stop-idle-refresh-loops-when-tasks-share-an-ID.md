---
id: BACK-1074
title: Stop idle refresh loops when tasks share an ID
status: Done
assignee:
  - '@codex'
created_date: '2026-12-16T17:43:56Z'
updated_date: '2026-12-16T17:57:05Z'
field_updated_at:
  content: '2026-12-16T17:57:05.371Z'
  status: '2026-12-16T17:57:05.371Z'
labels: []
dependencies: []
references:
  - content-store
  - src/ui/views/overview-view.ts
modified_files:
  - src/test/content-store.test.ts
  - src/core/content-store.ts
priority: high
type: bug
ordinal: 653000
workflow_history:
  - at: '2026-12-16T17:43:57Z'
    status: In Progress
  - at: '2026-12-16T17:57:04Z'
    checked: {ac: [1, 2, 3], dod: [1, 2, 3]}
  - at: '2026-12-16T17:57:05Z'
    from: In Progress
    status: Done
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
An idle Overview repeatedly reads the task list when the local working copy and another branch contain separate records with the same ID. Each read can start checks across all linked checkouts, keeping several CPU cores busy without any edits.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Repeated reads of unchanged tasks with the same ID do not publish task changes or restart the Overview refresh.
- [x] #2 Ambiguous task identities remain visible to conflict detection. A real edit or resolution still reaches live readers without duplicate notifications.
- [x] #3 Profile CPU, memory and Git activity before and after the fix and check related live readers for the same failure.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Capture the idle loop in an isolated checkout and extend the live store regression tests, including genuine edits and conflict resolution.
2. Compare like-for-like task state on refresh. Keep conflict checks and subscriber behavior for real changes intact.
3. Profile CPU, memory, Git calls and refresh events on unchanged fixtures. Exercise the other terminal views, CLI watch and browser readers for repeated work.
4. Check types, lint, live refresh tests and the build, then review the diff and verify the result on main.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
The regression failed before the fix on an unchanged read. The store now compares all active identities across refreshes and retains the one-row-per-ID view. A real Git fixture also verified that mixed-case IDs stay ambiguous, an edit to the other branch at the same timestamp publishes once, and removing that branch resolves the conflict.

On macOS with 25 worktrees, an idle Overview used 319% of one core before and 0.39% after in the same seven-second window after startup. A separate 200-second run averaged 4.8% after startup, including branch checks. Memory ranged from 134 to 159 MiB. Local OpenTelemetry spans showed 25 false task changes before and zero after. A connected browser stopped requesting repeated updates and received one update per real change. Checked all nine terminal tabs, workspace views and JSON watches.

227 focused tests passed across 12 files, plus type checks, Biome, the CLI build and cold and warm task-loading benchmarks. The final regression assertion also passed in the full 72-test store suite.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Stopped unchanged task conflicts from triggering repeated refreshes in the terminal and browser. The live store compares the same set of task identities before and after each read, preserving ambiguity and real edit notifications. Verified with regression tests, local CPU and memory profiles, and Git and OpenTelemetry traces.
<!-- SECTION:FINAL_SUMMARY:END -->
