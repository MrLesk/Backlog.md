---
id: BACK-1163
title: Offer the correct child project when linking a nested milestone
status: Done
assignee:
  - '@codex'
created_date: '2026-12-26T20:36:05Z'
updated_date: '2026-12-26T20:45:38Z'
field_updated_at:
  status: '2026-12-26T20:45:38.513Z'
  content: '2026-12-26T20:45:38.513Z'
labels: []
dependencies: []
references:
  - src/web/lib/workspace-milestones.ts
  - https://github.com/MrLesk/Backlog.md/issues/1376
modified_files:
  - src/server/index.ts
  - src/test/workspace-milestones.test.ts
  - src/utils/milestone-projects.ts
  - src/web/components/WorkspaceMilestones.tsx
  - src/web/lib/api.ts
  - src/web/lib/use-workspace-milestones.ts
  - src/web/lib/workspace-milestones.ts
type: bug
ordinal: 702000
workflow_history:
  - at: '2026-12-26T20:36:08Z'
    author: '@codex'
    status: In Progress
  - at: '2026-12-26T20:45:38Z'
    author: '@codex'
    from: In Progress
    status: Done
    checked: {ac: [1, 2], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
In a workspace with web and shop/web, New milestone in shop can show no project choices even though it lists the child milestones.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The nested form offers shop/web for a first link. The root web project remains unchanged.
- [x] #2 The new link can be edited and removed. Unavailable projects and ambiguous root links keep their existing behavior.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Exercise the new milestone dialog with a repeated project key. Use the nested workspace scope to choose the right project and check the saved link.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Reproduced the missing first link before the fix. Chromium created a linked milestone in shop/web with both repeated and unique project names. The outer project stayed unchanged. Verified editing and removing links. Type checks, lint, the build, 33 workspace tests, all 63 terminal tests in a color terminal and 9 component tests passed. Reviewed the code.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
The nested milestone form uses project paths from its own workspace for new links. Existing links remain selected even when a project leaves.
<!-- SECTION:FINAL_SUMMARY:END -->
