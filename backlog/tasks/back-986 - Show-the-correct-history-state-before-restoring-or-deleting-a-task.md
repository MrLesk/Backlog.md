---
id: BACK-986
title: Show the correct history state before restoring or deleting a task
status: Done
assignee:
  - '@codex'
created_date: '2026-12-14T01:15:32Z'
updated_date: '2026-12-14T01:18:59Z'
field_updated_at:
  status: '2026-12-14T01:18:59.946Z'
  content: '2026-12-14T01:18:59.946Z'
labels: []
dependencies: []
references:
  - core
  - api-client
  - src/server/project.ts
  - src/web/components/TaskDetails.tsx
modified_files:
  - src/test/server-cleanup-endpoint.test.ts
  - src/test/web-draft-editing.test.tsx
  - src/types/index.ts
  - src/core/backlog.ts
  - src/server/project.ts
  - src/web/lib/api.ts
  - src/web/components/TaskDetails.tsx
  - src/web/i18n/locales/en.ts
  - src/web/i18n/locales/de.ts
  - src/web/i18n/locales/es.ts
  - src/web/i18n/locales/fr.ts
  - src/web/i18n/locales/it.ts
  - src/web/i18n/locales/ja.ts
  - src/web/i18n/locales/ko.ts
  - src/web/i18n/locales/pt-BR.ts
  - src/web/i18n/locales/zh-CN.ts
type: bug
ordinal: 565000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
A task opened from Completed says it is archived. In a checkout inside a folder named completed, the browser also treats an unfinished archived task as completed and adds force=true to its delete request. The browser searches the whole file path, while the list and the delete guard use the project's actual history folders.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Identify an off-board task in the detail view by the same Completed or Archived state used by its list. Do not infer this from status, the current list filter or parent directories.
- [x] #2 Show the correct read-only notice and delete warning. Only a completed task can receive the force flag after confirmation. Preserve the existing restore, static, cross-branch, draft and server deletion rules.
- [x] #3 Verify with a project under a directory named completed, both history folders, cancelling the confirmation, and standalone and project task views. Run focused server and browser tests and the normal checks.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Compare both history lists and detail responses inside a project whose parent is named completed. Check the existing completed-history protection and tests.
2. Share the project storage check with the browser detail response. Use that result for the read-only notice and localized delete confirmation, and remove the browser path guess.
3. Prove the two request types and cancellation with browser mocks. Check both record states in Chrome on a temporary project and run the server, browser, type, style and build checks.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Reproduced in a local library project inside a directory named completed. The old browser sent ?force=true for a task in backlog/archive/tasks and described an item in Completed as archived. The new server and browser regression checks failed first. With the fix, cancelling sends no request. The browser mock sees force only for the confirmed completed record. The original server refusal and restore checks still pass.

Compared both lists and detail responses for an independent project and the same project in a workspace. Verified both read-only notices and actions in Chrome. Passed 116 focused tests, 123 browser tests, Bun and TypeScript checks, Biome, code hygiene and the CLI build. Existing read-only reasons, branch and draft rules and the server deletion guard remain unchanged.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Use the project's existing storage check for task lists and task details. The browser reads the returned state for the read-only notice, delete warning and explicit force flag. The warning for completed history is available in all nine browser languages.
<!-- SECTION:FINAL_SUMMARY:END -->
