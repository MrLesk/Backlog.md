---
id: BACK-1106
title: Fit short task details into two columns in the terminal
status: Done
assignee:
  - '@codex'
created_date: '2026-12-21T19:52:29Z'
updated_date: '2026-12-21T19:57:44Z'
field_updated_at:
  status: '2026-12-21T19:57:44.339Z'
  content: '2026-12-21T19:57:44.339Z'
labels: []
dependencies: []
references:
  - src/ui/task-viewer-with-search.ts
modified_files:
  - src/test/tui-app-shell.test.ts
  - src/ui/task-viewer-with-search.ts
type: enhancement
ordinal: 679000
workflow_history:
  - at: '2026-12-21T19:52:31Z'
    status: To Do
  - at: '2026-12-21T19:52:41Z'
    from: To Do
    status: In Progress
  - at: '2026-12-21T19:57:44Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3], dod: [1, 2, 3, 4]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
People reading a task from Kanban or Tasks often need to scroll past short metadata fields before they can see the description or checklist.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Use two columns for short date, priority/type and assignee/label pairs when the detail area has at least 60 text columns. Allow 28 cells per field and four spaces between columns.
- [x] #2 Stack fields in narrower panes. Keep long, unpaired and other fields full width without losing content or changing reading order.
- [x] #3 Both the Kanban popup and Tasks pane adapt to live resizing while keeping keyboard navigation and scrolling usable.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
- [x] #4 Check both views interactively with wide, mid-size and narrow terminals and long values.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Format short pairs in the shared task detail renderer using displayed cell widths. Keep unpaired and long values stacked.
2. Measure each detail area and update its contents in place on resize. Preserve the existing controls and focus.
3. Exercise the layout boundary, long values, scrolling and resizing in both views. Run focused and interactive tests, types and lint.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
The new shell test failed in both views before the change. It now verifies date and priority pairs, a long label and live resizing between 59 and 60 usable columns.
In tmux, resized both views from 158×38 down to 72×24 and back. A 28-cell label fits at the boundary, long lists and paths wrap, and Home, End and Escape still work. At 100×26 the sample Kanban task shows all three criteria.
Passed bun run check:types, bun run check, all 38 tui-app-shell tests and all 12 interactive tests. Code hygiene found no issues in the changed lines.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
The Kanban popup and Tasks pane now share a layout that pairs short fields when space permits. The width calculation reserves the scrollbar column. Resizing keeps the same scrollable widget and keyboard controls.
<!-- SECTION:FINAL_SUMMARY:END -->
