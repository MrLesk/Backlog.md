---
id: BACK-1162
title: Count and filter tasks by the correct milestone when a title is reused
status: Done
assignee:
  - '@codex'
created_date: '2026-12-26T20:35:59Z'
updated_date: '2026-12-26T20:43:12Z'
field_updated_at:
  status: '2026-12-26T20:43:12.056Z'
  content: '2026-12-26T20:43:12.056Z'
labels: []
dependencies: []
references:
  - statistics
  - https://github.com/MrLesk/Backlog.md/issues/1376
modified_files:
  - CLI-INSTRUCTIONS.md
  - src/cli.ts
  - src/core/backlog.ts
  - src/core/statistics.ts
  - src/core/workspace-milestone-filter.ts
  - src/server/browser-export.ts
  - src/test/cli-milestone-management.test.ts
  - src/test/workspace-milestones.test.ts
  - src/ui/board.ts
  - src/ui/task-viewer-with-search.ts
  - src/utils/milestone-filter.ts
  - src/utils/task-search.ts
  - src/web/components/TasksPage.tsx
  - src/web/lib/task-filters.ts
type: bug
ordinal: 702000
workflow_history:
  - at: '2026-12-26T20:36:02Z'
    author: '@codex'
    status: In Progress
  - at: '2026-12-26T20:43:12Z'
    author: '@codex'
    from: In Progress
    status: Done
    checked: {ac: [1, 2], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
A workspace task filter can follow an archived link after the title is reused. Statistics miss numeric aliases and can count a current task under an archived link.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Task list and flow prefer the active milestone for a title in the same project. An explicit archived ID still works.
- [x] #2 Statistics match the milestone list for numeric aliases and a title reused after archiving, including linked milestones.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Reproduce the two workspace cases. Resolve task values and queries against active and archived milestones with the same precedence used for assignments. Check ID, title and linked counts.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Reproduced three failures first. Verified archived links, reused titles and older ID forms with the compiled CLI. Type checks, Biome, 233 non-DOM tests and 64 browser component tests passed. Checked both command help pages and reviewed the changed code.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Task filters and statistics use the same milestone IDs as the board. A reused title picks the active milestone. The archived ID still selects the old one.
<!-- SECTION:FINAL_SUMMARY:END -->
