---
id: BACK-992
title: Wait for Rider to finish terminal edits
status: Done
assignee:
  - '@codex'
created_date: '2026-12-14T20:23:24Z'
updated_date: '2026-12-14T20:26:44Z'
field_updated_at:
  status: '2026-12-14T20:26:44.169Z'
  content: '2026-12-14T20:26:44.169Z'
labels: []
dependencies: []
references:
  - core
  - src/utils/editor.ts
modified_files:
  - src/test/server-project-files.test.ts
  - src/utils/editor.ts
  - ADVANCED-CONFIG.md
type: bug
ordinal: 571000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The Rider launcher can exit while the editor is still open. Backlog can then discard its temporary task copy or reload a document before the edit is saved.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Terminal editor handoff waits for Rider to finish before applying a saved edit.
- [x] #2 Existing explicit wait options are preserved. Other editor and browser launches retain their current behavior.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Reproduce an edit with a Rider launcher fixture that needs the wait option.
2. Add the wait option at the blocking launch only and document it.
3. Verify the saved task and other editor entry points.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
The installed Toolbox launcher recognizes both --wait and -w. Before the fix a stand-in opened the task but Backlog discarded its temporary copy. With the change, the same test saved the text, and the browser opened the project file directly. Checked 16 launch combinations, including explicit wait flags, an argument with a value, a similar program name and another editor. All 32 focused and 11 interactive tests passed, as did check:types, Biome and the changed-line review.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Backlog now waits for Rider when the terminal needs to read a saved file. This keeps edits from being lost when the launcher exits early. Browser launches and existing wait arguments stay unchanged.
<!-- SECTION:FINAL_SUMMARY:END -->
