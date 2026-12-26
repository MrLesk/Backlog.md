---
id: BACK-1164
title: >-
  Keep document and decision edits visible when committed in the same second as
  a squash
status: Done
assignee:
  - '@codex'
created_date: '2026-12-26T20:36:11Z'
updated_date: '2026-12-26T20:48:02Z'
field_updated_at:
  status: '2026-12-26T20:48:02.541Z'
  content: '2026-12-26T20:48:02.541Z'
labels: []
dependencies: []
references:
  - document-decision-records
  - https://github.com/MrLesk/Backlog.md/issues/1372
modified_files:
  - src/core/content-reader.ts
  - src/test/task-field-history.test.ts
type: bug
ordinal: 702000
workflow_history:
  - at: '2026-12-26T20:36:13Z'
    author: '@codex'
    status: In Progress
  - at: '2026-12-26T20:48:02Z'
    author: '@codex'
    from: In Progress
    status: Done
    checked: {ac: [1, 2], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Editing a document or decision on the topic branch just after an identical squash can show the previous contents and refuse the next edit. Git commit timestamps can tie.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The new text stays visible on both branches after an immediate commit and the edited copy can be edited again.
- [x] #2 A genuinely newer different version stays protected. Identical squashed records remain editable. Task identity does not change.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Reproduce equal commit timestamps with deterministic Git history. Use the record history to preserve a later edit and check both branches and the next save.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Reproduced an old title on the unmodified reader. Verified two immediate commits and both branches, along with newer copy protection. All 138 focused tests, types, lint and build passed. The compiled CLI read the new text and accepted the next edit for all 12 records with tied timestamps and both delayed controls. Reviewed the code.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
When Git timestamps tie, Backlog uses the document or decision history to recognize text replaced by an edit. Task identity and the guard for newer copies stay unchanged.
<!-- SECTION:FINAL_SUMMARY:END -->
