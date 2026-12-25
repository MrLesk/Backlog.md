---
id: BACK-897
title: >-
  Remove 1.x startup migrations, malformed-YAML config shims, completed folder,
  and legacy fallbacks
status: Done
assignee:
  - '@antigravity'
created_date: '2026-12-08T17:56:57Z'
updated_date: '2026-12-08T18:44:18Z'
labels: []
dependencies: []
references:
  - src/core/backlog.ts
  - src/file-system/operations.ts
  - src/file-system/config-serialization.ts
  - src/core/archived-task-move.ts
  - src/markdown/parser.ts
  - src/web/lib/task-filters.ts
modified_files:
  - ADVANCED-CONFIG.md
  - src/test/config-commands.test.ts
  - src/test/definition-of-done.test.ts
  - src/test/archived-task-folders.test.ts
  - src/test/cli-doctor.test.ts
  - src/test/markdown.test.ts
  - src/test/atomic-task-create.test.ts
  - src/test/atomic-task-edit.test.ts
  - src/test/web-tasks-page.test.tsx
  - src/test/web-task-detail-deeplink.test.tsx
priority: high
type: chore
ordinal: 477000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Every CLI and Web startup still runs 1.x migration parsers for config milestones, task-prefixed drafts, silent config rewriting, malformed YAML fallbacks, retired backlog/completed scanning, lock-bypass env vars, legacy Web URL filter aliases, and ambiguous 2-digit year dates. Shedding these compatibility layers simplifies Backlog 2.0 startup, config parsing, archiving, and date handling.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Startup config milestone migration, prefix-migration.ts, config-migration.ts, ensureConfigMigrated, migrateInitializedProject, and @deprecated BacklogConfig.milestones are removed without silently rewriting config.yml on startup
- [x] #2 Config reading and serialization parse valid YAML strictly without normalizeLegacyEditorConfig, escapeLegacyDefinitionOfDoneBackslashes, malformed-YAML line-parser fallbacks, or camelCase YAML key aliases
- [x] #3 backlog/completed directory scanning and doctor archived-task move logic are removed while keeping moveWithoutReplacing for active record archiving
- [x] #4 USE_GLOBAL_TASK_ID_LOCK=false lock bypass, legacy Web URL query parameters (highlight, labels, excludeStatuses), and 2-digit year date parsers (DD-MM-YY, DD/MM/YY, DD.MM.YY) are removed, and typecheck, Biome, and tests pass
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Remove config-migration.ts, prefix-migration.ts, startup milestone migration, ensureConfigMigrated, migrateInitializedProject, and BacklogConfig.milestones.
2. Replace malformed-YAML line-parser fallbacks, normalizeLegacyEditorConfig, escapeLegacyDefinitionOfDoneBackslashes, and camelCase config key aliases with strict YAML config parsing.
3. Remove ARCHIVED_TASK_DIRECTORIES ("completed") scanning and doctor archived-task move flow while keeping moveWithoutReplacing.
4. Remove USE_GLOBAL_TASK_ID_LOCK=false bypass, legacy Web URL query parameters, and 2-digit year date parsers, then verify typecheck, Biome, and tests.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Removed config-migration.ts, prefix-migration.ts, startup config milestone migration, ensureConfigMigrated, migrateInitializedProject, and BacklogConfig.milestones so startup never silently rewrites config.yml. Replaced line-by-line/malformed-YAML fallbacks, normalizeLegacyEditorConfig, escapeLegacyDefinitionOfDoneBackslashes, and camelCase YAML key aliases with strict YAML AST config parsing. Removed backlog/completed scanning and doctor archived-task move flow while retaining moveWithoutReplacing, and removed USE_GLOBAL_TASK_ID_LOCK=false bypass, legacy Web URL params (highlight, labels, excludeStatuses), and 2-digit year date parsers.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Removed 1.x startup config/milestone/draft-prefix migrations and silent config rewriting, enforced strict YAML parsing and canonical snake_case keys for config.yml, retired backlog/completed scanning and doctor archived-task move logic while preserving moveWithoutReplacing, and dropped USE_GLOBAL_TASK_ID_LOCK=false, legacy Web query aliases, and ambiguous 2-digit year date parsers. Verified with config, DoD, archive, doctor, lock, markdown, and Web TasksPage DOM tests.
<!-- SECTION:FINAL_SUMMARY:END -->
