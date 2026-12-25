---
id: BACK-900
title: Consolidate Milestones Core lifecycle and add milestone restore and delete
status: Done
assignee:
  - '@antigravity'
created_date: '2026-12-08T21:44:27Z'
updated_date: '2026-12-08T21:56:56Z'
labels: []
dependencies: []
references:
  - src/core/milestones.ts
  - src/utils/milestone-storage.ts
  - src/server/project.ts
  - src/web/components/MilestonesPage.tsx
  - src/web/components/TaskDetails.tsx
modified_files:
  - src/core/milestone-lifecycle.ts
  - src/utils/milestone-storage.ts
  - src/web/utils/milestones.ts
  - src/web/components/TaskDetails.tsx
  - src/file-system/operations.ts
  - src/core/backlog.ts
  - src/core/milestones.ts
  - src/cli.ts
  - src/server/project.ts
  - src/guidelines/cli-instructions/records.md
  - src/web/lib/api.ts
  - src/web/i18n/locales/en.ts
  - src/web/i18n/locales/de.ts
  - src/web/i18n/locales/es.ts
  - src/web/i18n/locales/fr.ts
  - src/web/i18n/locales/it.ts
  - src/web/i18n/locales/ja.ts
  - src/web/i18n/locales/ko.ts
  - src/web/i18n/locales/pt-BR.ts
  - src/web/i18n/locales/zh-CN.ts
  - src/web/components/MilestonesPage.tsx
  - src/test/cli-milestone-management.test.ts
  - src/test/server-milestone-broadcast.test.ts
  - src/test/web-milestones-page-search.test.tsx
priority: high
type: feature
ordinal: 480000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Milestone ID, title, and alias resolution is currently duplicated across four modules (src/core/milestones.ts, src/utils/milestone-storage.ts, src/server/project.ts, and 132 lines in TaskDetails.tsx), POST /api/milestones bypasses Core validation and Git auto-commit, src/core/milestones.ts imports node:fs/promises at top level while being transitively imported by the browser bundle, and archived milestones cannot be restored or permanently deleted.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Pure browser-safe src/core/milestone-lifecycle.ts owns milestone alias resolution, bucket/summary computation, and MilestoneCapabilities, replacing the duplicated resolvers in milestone-storage.ts, server/project.ts, and TaskDetails.tsx
- [x] #2 MilestoneHandlers returns structured domain results and POST /api/milestones delegates to Core with identical alias validation and Git auto-commit behavior
- [x] #3 Core, CLI (milestone list --archived, milestone restore, milestone delete), HTTP server (POST /api/milestones/:id/restore and /delete), and Web MilestonesPage support restoring and permanently deleting archived milestones
- [x] #4 Focused milestone unit, CLI, server, and Web DOM tests pass alongside check:types, Biome, codehygiene, and build
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Extract pure browser-safe src/core/milestone-lifecycle.ts owning MilestoneCapabilities, alias resolution, conflict checks, and bucket/summary builders with zero Node/Bun imports.
2. Re-export/delegate from src/core/milestones.ts, src/utils/milestone-storage.ts, and src/web/utils/milestones.ts, and remove the 132-line duplicate resolver in TaskDetails.tsx.
3. Add restoreMilestone and deleteArchivedMilestone in FileSystem, Core, and MilestoneHandlers, returning structured domain results from MilestoneHandlers.
4. Route POST /api/milestones through MilestoneHandlers.addMilestone for unified validation and Git auto-commit, and add milestone list --archived, restore, and delete across CLI, HTTP server, and Web MilestonesPage.
5. Run focused milestone unit, CLI, server, and Web DOM tests alongside check:types, Biome, codehygiene, and build.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Extracted browser-safe src/core/milestone-lifecycle.ts with zero Node/Bun imports, replaced duplicated milestone resolvers across milestone-storage.ts, server/project.ts, and 133 lines in TaskDetails.tsx, upgraded MilestoneHandlers to return structured domain results, routed POST /api/milestones through MilestoneHandlers.addMilestone for unified alias validation and Git auto-commit, and implemented milestone list --archived, milestone restore, and milestone delete across Core, CLI, HTTP Server, and Web MilestonesPage.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Consolidated Milestones Core lifecycle into pure browser-safe src/core/milestone-lifecycle.ts, eliminated 4x duplicated milestone alias resolvers, unified HTTP milestone creation with Core validation and Git auto-commit, and shipped milestone restore and permanent delete across Core, CLI, HTTP Server, and Web UI (verified with 66 passing unit, CLI, server, DOM, and i18n tests).
<!-- SECTION:FINAL_SUMMARY:END -->
