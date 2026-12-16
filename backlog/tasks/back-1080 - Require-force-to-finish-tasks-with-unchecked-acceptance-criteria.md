---
id: BACK-1080
title: Require --force to finish tasks with unchecked acceptance criteria
status: Done
assignee:
  - '@codex'
created_date: '2026-12-16T20:47:35Z'
updated_date: '2026-12-16T21:08:16Z'
field_updated_at:
  content: '2026-12-16T21:08:16.306Z'
  status: '2026-12-16T21:08:16.306Z'
labels: []
dependencies: []
references:
  - src/core/backlog.ts
  - src/cli.ts
  - src/utils/terminal-status.ts
  - https://github.com/MrLesk/Backlog.md/issues/1302
modified_files:
  - src/test/task-workflow-history.test.ts
  - src/test/core-move-tasks-to-status.test.ts
  - src/core/task-completion.ts
  - src/utils/task-builders.ts
  - src/core/backlog.ts
  - src/types/index.ts
  - src/cli.ts
  - src/test/server-tasks-spa-fallback.test.ts
  - src/core/task-lifecycle.ts
  - src/server/project.ts
  - src/web/lib/api.ts
  - src/web/components/DraftsList.tsx
  - src/web/components/Board.tsx
  - src/web/components/TaskDetails.tsx
  - src/web/i18n/locales/en.ts
  - src/web/i18n/locales/de.ts
  - src/web/i18n/locales/fr.ts
  - src/web/i18n/locales/es.ts
  - src/web/i18n/locales/it.ts
  - src/web/i18n/locales/pt-BR.ts
  - src/web/i18n/locales/ja.ts
  - src/web/i18n/locales/ko.ts
  - src/web/i18n/locales/zh-CN.ts
  - src/ui/board.ts
  - src/ui/task-viewer-with-search.ts
  - src/ui/views/drafts-view.ts
  - CLI-INSTRUCTIONS.md
  - src/guidelines/cli-instructions/task-finalization.md
  - src/test/web-task-details-unsaved-navigation.test.tsx
  - src/test/worktree-refresh.test.ts
priority: high
type: feature
ordinal: 659000
workflow_history:
  - at: '2026-12-16T20:47:35Z'
    status: In Progress
  - at: '2026-12-16T21:08:16Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3, 4], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
A task can currently be marked finished with promised work still unchecked. A comma-separated --check-ac list can also leave criteria open without a warning. A deliberate exception should leave the checklist honest.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Entering the final configured status with any acceptance criteria still open requires --force or a confirmed interactive equivalent. Refusal leaves that task untouched and explains the open criteria.
- [x] #2 Use the resulting checklist, including changes in the same operation. Accept repeated and comma-separated --check-ac positions and reject malformed lists without partial writes.
- [x] #3 Apply the same rule to create, edit, promote and board moves across CLI, terminal and browser. Keep per-task batch results, allow unrelated edits on finished tasks, and leave dependencies and Definition of Done rules unchanged.
- [x] #4 CLI help and shipped instructions explain how to finish normally or override the check without marking work complete.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Reproduce the silent comma-list and completion failures. Check the resulting criteria where core applies task changes and before board writes. Pass the explicit choice through command and interactive paths. Exercise custom statuses, drafts, same-edit checks, batch moves and refused edits with temporary projects. Verify shipped help, types, lint, builds and the affected suites.

A linked checkout can update the displayed text while a terminal edit is open. Verify that a status-only move uses the displayed checklist but a changed local body uses its own resulting checklist. Escape the configured status in the terminal draft prompt.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Reproduced skipped criteria, silent partial lists and the linked checkout case before the fixes. Verified CLI create, edit, draft promotion, 13 invalid lists, a custom final status, same-edit changes, and unchanged files after refusal. Tested single and batch moves, cancellation and confirmation with a real terminal and browser. Type checks, Biome, the build, 2,040 tests and 12 terminal tests passed. The suite skipped 13 tests.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Entering the final configured status checks the resulting acceptance criteria. The CLI lists open items and accepts --force for a deliberate exception. Interactive users can confirm. Comma-separated positions now work alongside repeated flags. An override leaves the checklist unchanged.
<!-- SECTION:FINAL_SUMMARY:END -->
