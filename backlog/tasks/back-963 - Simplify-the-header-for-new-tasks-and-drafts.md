---
id: BACK-963
title: Simplify the header for new tasks and drafts
status: Done
assignee:
  - '@codex'
created_date: '2026-12-13T17:43:24Z'
updated_date: '2026-12-13T17:46:00Z'
field_updated_at:
  status: '2026-12-13T17:46:00.411Z'
  content: '2026-12-13T17:46:00.411Z'
labels: []
dependencies: []
references:
  - src/web/components/TaskDetails.tsx
  - src/web/components/TaskPageLayout.tsx
modified_files:
  - src/test/web-task-details-unsaved-navigation.test.tsx
  - src/web/components/TaskDetails.tsx
  - src/web/components/TaskPageLayout.tsx
type: enhancement
ordinal: 543000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
New task and draft forms show two ways to leave in the header because the form and the shared task header both offer to close it. The layout button also separates the primary action from the right edge.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 New tasks and drafts show Expand or Collapse first, then Cancel and Create. There is only one visible action to dismiss creation.
- [x] #2 Cancel, Escape and clicking outside keep the same unsaved work and save-in-progress protections. Switching layouts keeps the form state.
- [x] #3 Existing tasks retain distinct actions to cancel edits and close the task.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Update the existing task creation tests for one dismissal action, control order and the three guarded ways to leave.
2. Tell the shared header when it is creating a task or draft, keeping Cancel and Create together after the layout toggle. Leave existing task controls intact.
3. Exercise switching layouts, unsaved work and saving on desktop and narrow screens, then run types, Biome, browser tests and the build.
<!-- SECTION:PLAN:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
The panel and full page now put Expand or Collapse before Cancel and Create. Cancel is the only dismissal button for a new task or draft. Existing tasks keep separate actions to stop editing and to close. The header regression failed before the change and passed after it. Verified unsaved changes and task navigation in Chromium and WebKit, narrow and desktop layouts, and one saved task and draft in an isolated project. All 249 browser DOM tests, types, Biome and the build passed.
<!-- SECTION:FINAL_SUMMARY:END -->
