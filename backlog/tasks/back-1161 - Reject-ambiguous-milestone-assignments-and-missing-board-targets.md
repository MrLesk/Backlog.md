---
id: BACK-1161
title: Reject ambiguous milestone assignments and missing board targets
status: Done
assignee:
  - '@codex'
created_date: '2026-12-26T19:10:07Z'
updated_date: '2026-12-26T19:11:41Z'
field_updated_at:
  status: '2026-12-26T19:11:41.480Z'
  content: '2026-12-26T19:11:41.480Z'
labels: []
dependencies: []
references:
  - src/core/milestone-lifecycle.ts
  - src/core/backlog.ts
modified_files:
  - src/core/backlog.ts
  - src/core/milestone-lifecycle.ts
  - src/server/project.ts
  - src/test/cli-milestone-management.test.ts
  - src/test/server-tasks-spa-fallback.test.ts
type: bug
ordinal: 701000
workflow_history:
  - at: '2026-12-26T19:10:10Z'
    status: In Progress
  - at: '2026-12-26T19:11:41Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
A task could be saved against one of two files with the same milestone ID. A board move also accepted a deleted milestone number. Keep the existing rules for named lanes and archived milestones.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Creating or editing a task with a duplicate milestone ID fails before writing, including by title.
- [x] #2 Reordering or moving a batch to a missing milestone ID fails before status, order or milestone changes.
- [x] #3 The board still supports named lanes, archived values and a drop with no milestone.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Exercise the CLI and both board writes with conflicting or missing milestone files. Check the ID returned by the existing resolver, use that check for ID-based drops and verify valid lanes and archived milestones.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Before the fixes the CLI accepted a duplicate ID and the browser returned 200 for a missing milestone. Both routes now reject the edit before writing. Passed 129 focused CLI, server, core and browser tests including archived and named lanes. Types, Biome, build and Code Hygiene review passed.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Verify the owner of the ID after resolving a title or number. Both browser drop paths reuse that check for milestone IDs and report a client error on refusal.
<!-- SECTION:FINAL_SUMMARY:END -->
