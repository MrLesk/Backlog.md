---
id: BACK-1157
title: Move cards between workspace board columns
status: Done
assignee:
  - '@codex'
created_date: '2026-12-26T18:48:33Z'
updated_date: '2026-12-26T19:08:42Z'
field_updated_at:
  status: '2026-12-26T19:08:42.811Z'
  content: '2026-12-26T19:08:42.811Z'
labels: []
dependencies: []
references:
  - https://github.com/MrLesk/Backlog.md/issues/1383
  - >-
    https://github.com/anchapin/Backlog.md/tree/tasks/back-1115-move-cards-on-workspace-board
modified_files:
  - README.md
  - src/core/workspace-board.ts
  - src/test/web-workspace-overview.test.tsx
  - src/test/workspace-board.test.ts
  - src/web/components/BoardColumn.tsx
  - src/web/components/WorkspaceBoard.tsx
  - src/core/backlog.ts
  - src/types/index.ts
  - src/utils/status-callback.ts
  - src/core/task-lifecycle.ts
  - src/server/project.ts
  - src/test/server-tasks-spa-fallback.test.ts
  - src/web/lib/api.ts
type: feature
ordinal: 700000
workflow_history:
  - at: '2026-12-26T18:48:38Z'
    status: In Progress
  - at: '2026-12-26T18:54:55Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3], dod: [1, 2, 3]}
  - at: '2026-12-26T19:06:38Z'
    from: Done
    status: In Progress
  - at: '2026-12-26T19:08:42Z'
    from: In Progress
    status: Done
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
A workspace user can change a task status by dragging its card to a column available in its own project. Preserve project configuration and ignore same-column drops.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Targets unavailable to the card project dim during drag and reject the drop.
- [x] #2 A valid drop writes only the source project status, including the correct Done or Completed spelling.
- [x] #3 The board reflects the saved task and leaves ordering, project settings and read-only views unchanged.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Review the contributor branch against current main. Reuse shared project status and task update rules, and verify drag, invalid destinations and write failures on a mixed-project board.

Ask for confirmation when a workspace drop runs a status command. Tie approval to the project, task, status and configured command. Verify that cancelling preserves task state.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Adapted Alex Chapin’s status mapping, drag handlers and regression scenario from #1383 to the current milestone lanes and project browser access. The failed drag case now passes. All 15 focused tests, types, lint, build and code hygiene passed. Chromium rejected an invalid target, moved only api::TASK-1 to Completed and left both configuration files byte-identical.

Review found that the board move endpoint can assign new ordinals to existing cards. Switched to the single-task status update. The endpoint test failed before the change. Verified in Chromium with a populated destination that the neighboring file was unchanged byte for byte and the moved card kept ordinal 1000.

A workspace move asks before running a project or task status command. The regression initially returned success without a prompt. Now consent is tied to the exact command and move, and changing the command requires fresh consent. Chromium verified cancel, approve and correct final status with sibling and settings unchanged. Passed 58 focused tests, types, Biome, build and Code Hygiene review on current main.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Drag a card to another supported status in the same lane. The board uses the workflow of the source project and keeps branch-only and published cards read-only.
<!-- SECTION:FINAL_SUMMARY:END -->
