---
id: BACK-1073
title: Say that cleanup moves finished tasks to Completed instead of archiving them
status: Done
assignee:
  - '@claude'
created_date: '2026-12-16T02:38:38Z'
updated_date: '2026-12-16T02:47:53Z'
field_updated_at:
  status: '2026-12-16T02:47:53.028Z'
  assignee: '2026-12-16T02:42:57.960Z'
  content: '2026-12-16T02:47:53.028Z'
labels: []
dependencies:
  - BACK-1044
references:
  - src/core/backlog.ts
  - src/cli.ts
  - src/web/i18n/locales/en.ts
  - src/web/components/CleanupModal.tsx
modified_files:
  - src/core/backlog.ts
  - src/cli.ts
  - src/guidelines/human-instructions/overview.md
  - CLI-INSTRUCTIONS.md
  - src/test/server-cleanup-endpoint.test.ts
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
ordinal: 652000
workflow_history:
  - at: '2026-12-16T02:38:41Z'
    status: To Do
  - at: '2026-12-16T02:42:57Z'
    from: To Do
    status: In Progress
  - at: '2026-12-16T02:47:53Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3, 4], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The browser's cleanup dialog asks 'Are you sure you want to archive N tasks?', its button says 'Archive N Tasks', and its result says 'Successfully archived N of M tasks.' (formatCleanupResult in src/core/backlog.ts). `backlog cleanup` is described as 'archive tasks in the final status'. The cleanup moves finished tasks to the completed folder, and they appear on the Completed tab. Archiving is a different action, and archived tasks appear on the Archived tab. A person who reads 'archive' looks for the moved tasks in the wrong place. The empty Completed tab (BACK-1044) now sends people to this cleanup. Found in the review of BACK-1044.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The browser's cleanup dialog, its confirmation, its button and its result say that the tasks move to Completed, and none of them calls it archiving.
- [x] #2 backlog cleanup's help, prompts and result lines, and any shipped guide that describes cleanup, use the same words.
- [x] #3 Every interface language says the same.
- [x] #4 Archiving a task (task archive and the Archived tab) keeps its own wording.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Browser: give the five cleanup texts that say archive (cleanup.confirmOne/Other, cleanup.archiving, cleanup.archiveOne/Other) new values in all nine locales that say the tasks move to Completed, naming the tab with its label in each language. Leave CleanupModal.tsx and the key names alone: the other agent's open work edits the lines around those keys.
2. Result: formatCleanupResult in src/core/backlog.ts says Successfully moved N of M tasks to Completed and Failed to move task X to Completed. The browser toast and backlog cleanup both print it. The error for a task that changed while cleanup was starting says to preview again before cleaning up.
3. CLI: backlog cleanup's description, its non-terminal refusal, its found list, its confirmation and its progress line say move to Completed; one help note says the moved tasks are listed by backlog task list --completed.
4. Guide: human-instructions/overview.md says backlog cleanup moves finished tasks off the board to Completed.
5. Archive keeps its own wording: task archive, the Archived tab and the records guide's Archive entry are not changed.
6. Update the exact result in src/test/server-cleanup-endpoint.test.ts. Type check, bun run check ., focused tests, codehygiene, and a browser check of the dialog.
<!-- SECTION:PLAN:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Cleanup now says it moves finished tasks to Completed, where they appear, in the browser, the CLI and the guides. Archive keeps its own wording.

- Browser: the cleanup confirmation, its button and its progress label (cleanup.confirmOne/Other, cleanup.archiveOne/Other, cleanup.archiving) say the tasks move to Completed in all nine languages, naming the Completed tab by its label in each language. Only values changed: CleanupModal.tsx and the key names are untouched, because another agent's open work edits the lines around those keys.
- Result: formatCleanupResult in src/core/backlog.ts, shared by the browser toast and backlog cleanup, says Successfully moved N of M tasks to Completed and Failed to move task X to Completed. Its comment says why cleanup never says archive. The error for a task that changed while cleanup was starting now says to preview again before cleaning up.
- CLI: backlog cleanup's description, its non-terminal refusal, its found list, its confirmation and its progress line say move to Completed. A help note says the moved tasks keep their IDs and links and are listed by backlog task list --completed.
- Guides: human-instructions/overview.md and the cleanup row of CLI-INSTRUCTIONS.md say cleanup moves finished tasks to Completed.
- Unchanged: task archive, the Archived tab, the records guide's Archive entry and CLI-INSTRUCTIONS.md's Archive paragraph.

Verification: src/test/server-cleanup-endpoint.test.ts pins the new result message and failed on the old wording. Type check, bun run check ., the cleanup endpoint and agent-instructions tests (37) and the three shipped-guide tests pass. backlog cleanup --help and the non-terminal refusal were read from the source CLI. An expect-driven run in a throwaway project showed Found 2 tasks to move to Completed, Move 2 tasks to Completed?, Moving tasks to Completed..., Successfully moved 2 of 2 tasks to Completed., and the tasks in backlog/completed/. In the browser on a playground copy, the dialog showed the English confirmation and button, the toast said Successfully moved 1 of 1 task to Completed., the task appeared on the Completed tab, and the German confirmation read correctly.

Not done: the key names cleanup.archiving and cleanup.archiveOne/Other still say archive; renaming them needs CleanupModal.tsx lines next to the other agent's changes. The result lines are English in every language, as before. A failure reason from the shared archive step can still say the task cannot be archived. Native speakers have not reviewed the translations.
<!-- SECTION:FINAL_SUMMARY:END -->
