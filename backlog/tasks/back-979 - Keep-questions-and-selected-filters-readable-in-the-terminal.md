---
id: BACK-979
title: Keep questions and selected filters readable in the terminal
status: Done
assignee:
  - '@codex'
created_date: '2026-12-13T23:13:44Z'
updated_date: '2026-12-13T23:34:07Z'
field_updated_at:
  status: '2026-12-13T23:34:07.457Z'
  content: '2026-12-13T23:34:07.461Z'
labels: []
dependencies: []
references:
  - terminal-widgets
  - src/ui/components/task-questions.ts
  - src/ui/components/filter-header.ts
modified_files:
  - src/ui/components/filter-header.ts
  - src/ui/components/task-questions.ts
  - src/ui/components/filter-popup.ts
type: bug
ordinal: 558000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Answering ORB-1 Q1 hides the question after a clipped one-line preview, so a person cannot see the sampling conditions when answering. In Tasks and Kanban the same single-line clipping shows No instead of No milestone and drops the dropdown indicator.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Answering shows the selected question as read-only text. Long or multi-line questions are readable while typing and never become part of the answer. Preserve ask, save and cancel.
- [x] #2 In Tasks and Kanban show No milestone and its indicator at 80 columns and ordinary desktop widths. Long selected filters keep a clear indicator.
- [x] #3 Check both workflows in an interactive terminal and run the relevant repository checks.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Reproduce in the terminal with Orbit's real question and Backlog's milestone filter. Inspect existing interaction coverage and the widgets' wrapping and scrolling support.
2. Keep the question visible above the input, with access to overflow, and leave the stored answer and the other prompts unchanged. Reserve width for the milestone option and fit longer filter values without losing the arrow.
3. Exercise cancel, save, narrow and wide layouts, and run the interactive, type and Biome checks.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
In an 80 × 24 terminal the old picker hid its footer and the answer input hid the selected question. Reserved space for the title and footer in both pickers, kept the question separate from the input, and made overflowing question text scroll with Page Up and Page Down. Verified short and multi-line answers, ask, cancel, and save in an isolated Orbit board. The saved answer contains only the typed reply. In the Backlog project, Tasks and Kanban now show No milestone and the arrow, long values retain the arrow at 136 columns, and the label picker accepts mouse Apply and Cancel at 80 columns. Bun and TypeScript checks, Biome, 110 focused tests and all 11 interactive tests passed. Code Hygiene reported no findings in the changed lines.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Keep the question in view when replying in the terminal. Fit the selected filter and dropdown arrow in Tasks and Kanban and leave the picker controls visible.
<!-- SECTION:FINAL_SUMMARY:END -->
