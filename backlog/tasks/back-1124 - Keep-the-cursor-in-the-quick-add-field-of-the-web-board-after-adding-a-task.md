---
id: BACK-1124
title: Keep the cursor in the quick add field of the web board after adding a task
status: Done
assignee:
  - '@claude'
created_date: '2026-12-24T18:26:05Z'
updated_date: '2026-12-24T18:33:07Z'
field_updated_at:
  status: '2026-12-24T18:33:07.668Z'
  content: '2026-12-24T18:33:07.668Z'
labels: []
dependencies: []
references:
  - https://github.com/MrLesk/Backlog.md/pull/1390
  - src/web/components/ColumnQuickAdd.tsx
modified_files:
  - src/web/components/ColumnQuickAdd.tsx
  - src/test/web-board-batch-move.test.tsx
type: bug
ordinal: 688000
workflow_history:
  - at: '2026-12-24T18:26:08Z'
    status: In Progress
  - at: '2026-12-24T18:33:07Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Quick add on the web board stays open after a task is added, so that several titles can be typed in a row. But the cursor leaves the field, and the next title goes nowhere until the person clicks the field again.

The field is disabled while the save runs, so the browser takes the cursor away. The code asks for it back before the field is enabled again, and browsers ignore that request.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 After a task is added with Enter or with the Add task button, the quick add field is empty and has the cursor, so the next title can be typed without a click
- [x] #2 The field also has the cursor and keeps the title when the person declines to finish a task with open items, and when the save fails
- [x] #3 While a save runs, the title cannot be changed and a second Enter does not add the task twice. A person who moves to another control meanwhile keeps the cursor there
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Add a quick add test that fails on main: after the Add task button the cursor is back in the field, and a second Enter during the save adds nothing.
2. In ColumnQuickAdd.tsx, make the field read-only instead of disabled while saving, and give it the cursor before the save starts.
3. Try both builds, main and the branch, in a real browser.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
The new test failed before the fix: after a click on Add task the cursor was on the button. In a real browser with a build of main, the keys pressed after a save went to the page and the field stayed empty.

The field gets the cursor before the save starts, not after it. Otherwise a person who moved to another control during the save would be pulled back.

Checked with a compiled build and real key presses: three titles in a row without a click, the Add task button, a slow save with a second Enter and more letters (one task added, letters ignored), moving to the search field during the save, No and Yes to the completion question, and a rejected save. The completion question was answered by a hook, so the native dialog itself was not seen.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
The quick add field of the web board keeps the cursor while a task is saved, so several titles can be typed in a row. During the save the field is now read-only instead of disabled, because browsers take the cursor out of a disabled field. After a click on Add task, the cursor returns to the field before the save starts. The same holds after a No to the completion question and after a failed save, where the title stays too.

Verified with a new test that fails on main, type check, Biome and a compiled build in a real browser. In the full suite two tests failed on this machine, and both also fail on the unchanged main: one in scripts/update-nix.test.cjs needs a newer npm, and a file watcher test in core-records-lifecycle.test.ts times out when the machine is busy (16 of 48 runs on main under load, 0 of 8 alone on the branch).
<!-- SECTION:FINAL_SUMMARY:END -->
