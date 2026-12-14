---
id: BACK-993
title: Keep Markdown separators beside the terminal scrollbar on one line
status: Done
assignee:
  - '@codex'
created_date: '2026-12-14T20:23:33Z'
updated_date: '2026-12-14T20:31:41Z'
field_updated_at:
  status: '2026-12-14T20:31:41.953Z'
  content: '2026-12-14T20:31:41.953Z'
labels: []
dependencies: []
references:
  - package.json
  - bun.lock
modified_files:
  - package.json
  - bun.lock
type: bug
ordinal: 572000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
A separator rendered to the full widget width wraps its last character onto the next line when the scrollbar occupies one column. The fix is in the terminal widget library.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Backlog installs neo-neo-bblessed 2.0.1 from the registry on a clean checkout.
- [x] #2 A Markdown rule fits the available text width with a scrollbar and the body follows on the next line.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Reproduce and correct the widget in the fork and verify publication.
2. Pin the released package and update the lockfile.
3. Check a clean install and terminal rendering with Backlog.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
In a 40-column pane the final rule character occupied the body row. The regression test failed before the widget fix. All 447 tests and both runtime smoke checks passed in the fork after it. GitHub published neo-neo-bblessed 2.0.1 from 1e3a59f. Verified the package integrity against npm, a fresh frozen install, and rendering with and without a scrollbar at 34, 40, 81 and 110 columns. Backlog passed types, Biome, 118 focused and 11 interactive tests.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Backlog now uses neo-neo-bblessed 2.0.1. A Markdown separator respects the scrollbar so the next row contains the body text.
<!-- SECTION:FINAL_SUMMARY:END -->
