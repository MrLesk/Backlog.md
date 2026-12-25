---
id: BACK-1041
title: Find the workspace's own tasks, documents and decisions in search
status: Done
assignee:
  - '@codex'
created_date: '2026-12-15T22:23:31Z'
updated_date: '2026-12-16T08:08:44Z'
field_updated_at:
  status: '2026-12-16T08:08:44.181Z'
  assignee: '2026-12-16T08:06:40.875Z'
  content: '2026-12-16T08:08:44.181Z'
labels: []
dependencies: []
references:
  - src/web/components/SearchDialog.tsx
  - src/web/hooks/useProjectSearches.ts
modified_files:
  - src/test/web-search-dialog.test.tsx
  - src/web/components/SearchDialog.tsx
type: bug
ordinal: 620000
workflow_history:
  - at: '2026-12-15T22:23:33Z'
    status: To Do
  - at: '2026-12-16T08:06:40Z'
    from: To Do
    status: In Progress
  - at: '2026-12-16T08:08:44Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3, 4, 5], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
In a workspace, the search dialog searches every mounted project but not the workspace root, so a search for ORB-1 lists STORE-1 first and Enter opens the wrong task. BACK-869 left the root out because a search could fetch and create folders before BACK-870. A measurement on current main shows a root search fetches and creates folders exactly as the root read the workspace already makes on every page, so the reason no longer holds.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 At a workspace, the search dialog lists matching tasks, documents and decisions owned by the workspace root
- [x] #2 On the workspace's pages, the root's results come first and Enter on ORB-1 opens ORB-1
- [x] #3 A root document or decision result opens its workspace page and a root task result opens that task
- [x] #4 A search creates no folder and runs no fetch beyond what opening the workspace already does
- [x] #5 Tests cover a root task and a root document result
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Fan out over the workspace projects with the root. Keep the selected project first and open root task and record results at their respective pages. Use only the existing read-only search and status requests.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
The regression selected ORCH-1 before the fix. With the root included it selects ORB-1 and Enter opens /projects/@root/board. Root documents and decisions use /workspace. Only the existing read-only search and status routes are used. Types, Biome, hygiene and 105 focused tests passed.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
The regression selected ORCH-1 before the fix. With the root included it selects ORB-1 and Enter opens /projects/@root/board. Root documents and decisions use /workspace. Only the existing read-only search and status routes are used. Types, Biome, hygiene and 105 focused tests passed.
<!-- SECTION:FINAL_SUMMARY:END -->
