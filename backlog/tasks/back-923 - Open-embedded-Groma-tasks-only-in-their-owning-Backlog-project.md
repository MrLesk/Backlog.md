---
id: BACK-923
title: Open embedded Groma tasks only in their owning Backlog project
status: Done
assignee:
  - '@codex'
created_date: '2026-12-11T22:05:58Z'
updated_date: '2026-12-11T22:11:37Z'
labels: []
dependencies: []
references:
  - src/web/components/ArchitecturePage.tsx
modified_files:
  - src/test/web-groma-architecture.test.tsx
  - src/web/components/ArchitecturePage.tsx
type: bug
ordinal: 503000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
When the embedded map opens a task with no project, the workspace currently chooses the first child with that ID. A parent and its children can use the same local ID. Opening the wrong task exposes an unrelated record for editing.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Root and child selections route to the right project, including inside a nested map.
- [x] #2 A selection without a project opens only when one owner is known in the selected workspace scope. An ambiguous or unknown selection cannot reuse a previous panel owner.
- [x] #3 Verify the handoff with one parent and two children sharing TASK-1, and check ordinary task links.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Extend the existing architecture browser coverage. The manifesto requires unambiguous identity. Current tests cover setup but miss an ownerless selection opening the first child or keeping the previous project in the URL. Exercise root, child, unknown and shared IDs through the map message and router.
2. Respect explicit project keys relative to the displayed map. For a bare ID, look across the loaded scope including its own tasks, accept exactly one owner and clear the previous project otherwise. Keep the existing missing-project notice.
3. Run focused browser checks, types, Biome, a CLI build and the three-project browser scenario with Groma.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
The new browser test first failed when a shared ID without a project opened a task in Commerce. It now covers the root and child of a nested map, shared and unique IDs, and an unknown project after a panel was already open. In a browser, each of three TASK-1 selections opened its own description. ORB-1, COM-1 and STORE-3 opened in the right projects on the full and nested maps.

Type checks, Biome, the CLI build and 57 focused architecture, workspace and task link tests passed. Type checks and the four architecture tests also passed in a clean copy with just this fix. The repository Biome check skips TSX. A separate comparison with TSX enabled found only existing diagnostics. Code Hygiene found no issues in the changed lines.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Backlog resolves task links within the displayed Groma map. For a selection without a project, it requires complete task lists and exactly one matching owner. Unresolved selections clear the previous project so the wrong task cannot open. Regression tests and six browser selections verified the fix.
<!-- SECTION:FINAL_SUMMARY:END -->
