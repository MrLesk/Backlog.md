---
id: BACK-840
title: Preserve the current task page when an earlier archive finishes
status: Done
assignee:
  - '@codex'
created_date: '2026-11-29T21:58:00Z'
updated_date: '2026-11-29T21:59:00Z'
labels:
  - web
dependencies: []
references:
  - src/web/App.tsx
  - src/test/web-task-detail-deeplink.test.tsx
modified_files:
  - src/test/web-task-detail-deeplink.test.tsx
  - src/web/App.tsx
priority: high
type: bug
ordinal: 438000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
If a person archives one task, opens a different task from sidebar search and starts editing before the archive response arrives, the browser closes the second task and loses the edit.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 After navigating away during an archive request, the current route and unsaved edits survive the response.
- [x] #2 An archived task leaves the active task list, including when committing its move fails. If its original page is still open, that page closes as before.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Extend the routed task integration test. Hold the archive response, edit a separate task opened from sidebar search, release the response and check the route and typed title after the refresh.
2. Use the task page session that started the archive to decide whether it can close the current page. Refresh the task data after a successful move, including a move followed by a commit failure.
3. Run the archive, navigation and in-place refresh checks, type check and Biome.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
The regression test failed on main because a delayed archive sent the editor to /tasks. With the session check, the second task retains its edited title and the archive still refreshes the list. In the compiled browser in Chrome, the title remained editable and saved. The CLI confirmed both the saved title and the archived task leaving the active list. All 67 tests across task routes, unsaved navigation, cleanup notices and in-place refresh passed, including the existing test for a commit failure after the move. Type checking, Biome and the build passed.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
An archive response now closes only the task page that started the request. A person can open and edit another task while waiting. The browser still refreshes the archived task and warns if its move succeeded but its commit failed.
<!-- SECTION:FINAL_SUMMARY:END -->
