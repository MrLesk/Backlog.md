---
id: BACK-1178
title: Require markers for task sections and migrate legacy sections
status: Done
assignee: []
created_date: '2026-12-29T07:35:45Z'
updated_date: '2026-12-29T07:50:25Z'
field_updated_at:
  status: '2026-12-29T07:50:25.822Z'
  content: '2026-12-29T07:50:25.822Z'
labels: []
dependencies: []
references:
  - https://github.com/MrLesk/Backlog.md/issues/1466
  - src/markdown/structured-sections.ts
  - src/core/upgrade-v1.ts
  - src/cli.ts
modified_files:
  - CLI-INSTRUCTIONS.md
  - MIGRATING-TO-2.0.md
  - src/cli.ts
  - src/constants/index.ts
  - src/core/backlog.ts
  - src/core/unmarked-section-repair.ts
  - src/core/upgrade-v1.ts
  - src/file-system/operations.ts
  - src/guidelines/human-instructions/overview.md
  - src/markdown/serializer.ts
  - src/markdown/structured-sections.ts
  - src/test/cli-doctor.test.ts
  - src/test/cli-init-create.test.ts
  - src/test/cli-task-view-edit.test.ts
  - src/test/cli-upgrade-v1.test.ts
  - src/test/markdown.test.ts
  - src/test/search-service.test.ts
  - src/test/structured-sections-code-fences.test.ts
  - src/test/task-field-history.test.ts
  - src/test/task-workflow-history.test.ts
  - src/test/worktree-refresh.test.ts
type: enhancement
ordinal: 711000
workflow_history:
  - at: '2026-12-29T07:35:49Z'
    status: To Do
  - at: '2026-12-29T07:35:56Z'
    from: To Do
    status: In Progress
  - at: '2026-12-29T07:50:25Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3, 4, 5], dod: [1, 2, 3, 4]}
---

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Task and draft structured sections and checklists are read and written through explicit BEGIN/END markers only, removing legacyMatches and regex-based unmarked section matching.
- [x] #2 Fenced examples containing Backlog section headings or sentinel markers, and cross-section examples inside other marked sections, remain untouched on edit.
- [x] #3 Automatic data upgrade (v2.2.0) wraps unambiguous unmarked task and draft sections in canonical markers and leaves ambiguous ones untouched with guidance to run backlog doctor.
- [x] #4 backlog doctor spots repairable and ambiguous unmarked task/draft sections, previews repairs, and backlog doctor --fix wraps repairable files safely.
- [x] #5 Shipped docs and tests cover the markers-only contract, upgrade, doctor repair, and #1466 regressions.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
- [x] #4 bun run check:types passes when TypeScript touched
- [ ] #5 bun run check passes when formatting/linting touched
- [ ] #6 bun run test passes
- [ ] #7 bun run build passes
<!-- DOD:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Implemented Option A for #1466: markers-only section parsing, top-level code-fence protection, cross-section strip guard, v2.2.0 automatic marker upgrade, backlog doctor unmarked-section repair, doc updates, and regression tests.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Removed legacyMatches and regex-based unmarked task section matching so task and draft sections are owned strictly by explicit BEGIN/END markers. Added top-level code-fence protection for sentinel scanners and cross-section guards in stripSectionInstances, resolving #1466 for both headings and sentinel markers inside code fences. Added a v2.2.0 automatic data upgrade and backlog doctor / doctor --fix support for wrapping unambiguous unmarked sections while leaving ambiguous ones for review.
<!-- SECTION:FINAL_SUMMARY:END -->
