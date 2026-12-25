---
id: BACK-891
title: >-
  Unify Backlog 2.0 Core document and decision identity allocation and doctor
  repair
status: Done
assignee:
  - '@antigravity'
created_date: '2026-12-08T17:28:30Z'
updated_date: '2026-12-08T17:44:24Z'
labels: []
dependencies: []
references:
  - src/core/backlog.ts
  - src/utils/id-generators.ts
  - src/core/duplicate-task-repair.ts
  - src/cli.ts
modified_files:
  - src/core/duplicate-task-repair.ts
  - src/core/backlog.ts
  - src/core/workspace-records.ts
  - src/utils/id-generators.ts
  - src/cli.ts
  - src/test/cli-doc-archive.test.ts
  - src/test/cli-decision-archive.test.ts
  - src/test/cli-doctor.test.ts
  - src/file-system/operations.ts
  - src/core/content-store.ts
priority: high
type: feature
ordinal: 471000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Documents and decisions still allocate IDs through a separate branch-scanning helper that skips sibling worktrees and counts current-branch committed deletions, while duplicate document or decision IDs cannot be repaired by backlog doctor --fix and list commands do not warn when duplicate IDs exist.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Document and decision ID allocation uses Core.generateNextId across active, archived, sibling worktree, and non-current branch records, removing separate legacy ID allocation logic
- [x] #2 backlog doctor previews and repairs duplicate document and decision IDs with --fix and --fix --yes using deterministic keeper selection without deleting files
- [x] #3 Document and decision bodies starting with horizontal rules (---) round-trip intact across create and update
- [x] #4 Focused tests, typecheck, Biome check, and codehygiene pass
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Unify Document and Decision ID allocation into Core.generateNextId across active, archived, sibling worktrees, and non-current branches, updating backlog.ts and workspace-records.ts to use Core.generateNextId and retiring legacy generateNextDocId/generateNextDecisionId branch scan duplication.
2. Add duplicate document and decision ID preview and atomic --fix repair (Core.previewDuplicateContentIdRepair / Core.repairDuplicateContentIds) with deterministic keeper selection, non-standard filename support (such as my-copy.md -> doc-N - Title.md), reference review lines, and blocked-reason safety.
3. Wire backlog doctor and doctor --fix / --fix --yes to preview and repair duplicate document and decision IDs while keeping missingIds and unreadable files diagnostic-only.
4. Verify horizontal-rule (---) document/decision round-trips, add focused tests for worktree/branch doc and decision ID allocation and doctor duplicate doc/decision repair, and run check:types, Biome, codehygiene, and tests.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Unified doc and decision ID allocation into Core.generateNextId (active, archived, unreadable filenames, sibling worktrees, and branches), removed src/utils/id-generators.ts, added previewDuplicateContentIdRepair and applyDuplicateContentIdRepair, wired backlog doctor --fix, and verified 36/36 cli-doctor tests, check:types, Biome, and codehygiene.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Unified document and decision ID allocation into Core.generateNextId with sibling-worktree and cross-branch reservation, deleted legacy src/utils/id-generators.ts, added deterministic preview and atomic repair of duplicate document and decision IDs (including non-standard filenames) to backlog doctor --fix, and verified leading --- bodies, typecheck, Biome, codehygiene, and doctor/archive test suites.
<!-- SECTION:FINAL_SUMMARY:END -->
