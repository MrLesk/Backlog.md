---
id: BACK-1076
title: Keep task text and comments readable around Markdown markers
status: Done
assignee:
  - '@codex'
created_date: '2026-12-16T20:32:04Z'
updated_date: '2026-12-16T20:34:34Z'
field_updated_at:
  content: '2026-12-16T20:34:34.610Z'
  status: '2026-12-16T20:34:34.610Z'
labels: []
dependencies: []
references:
  - src/markdown/structured-sections.ts
  - https://github.com/MrLesk/Backlog.md/issues/1267
modified_files:
  - src/test/cli-task-view-edit.test.ts
  - src/markdown/structured-sections.ts
priority: high
type: bug
ordinal: 655000
workflow_history:
  - at: '2026-12-16T20:32:04Z'
    status: In Progress
  - at: '2026-12-16T20:34:34Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
A section can begin with an indented marker that becomes active when saved. An example Comments heading and opening marker inside a description can also consume the real comments, hiding later appends.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 An edit that would expose a section’s own full-line marker is refused before writing. Inline mentions still work.
- [x] #2 A Comments opening inside a task text section remains literal. Existing and newly appended comments stay visible once each.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Exercise edits with an indented first marker and an unfinished Comments example. Existing tests check incomplete comments but miss the stored shape and the next append. Validate the trimmed section input and skip protected openings when locating or replacing real comments. Verify CLI round trips and Markdown tests.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Both regressions failed before the change. The rebuilt CLI refused 64 marker inputs without altering the file and preserved eight inline mentions. Uppercase and lowercase Comments examples both kept earlier and later comments through a checklist edit. All 91 focused tests, types, Biome, the build and the readability review passed.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Validate section markers after trimming, and locate real comment sections outside other task text. An example inside a description no longer hides comments or causes the next append to duplicate the section.
<!-- SECTION:FINAL_SUMMARY:END -->
