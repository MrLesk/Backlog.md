---
id: BACK-1073
title: Say that cleanup moves finished tasks to Completed instead of archiving them
status: To Do
assignee: []
created_date: '2026-12-16T02:38:38Z'
labels: []
dependencies:
  - BACK-1044
references:
  - src/core/backlog.ts
  - src/cli.ts
  - src/web/i18n/locales/en.ts
  - src/web/components/CleanupModal.tsx
type: bug
ordinal: 652000
workflow_history:
  - at: '2026-12-16T02:38:41Z'
    status: To Do
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The browser's cleanup dialog asks 'Are you sure you want to archive N tasks?', its button says 'Archive N Tasks', and its result says 'Successfully archived N of M tasks.' (formatCleanupResult in src/core/backlog.ts). `backlog cleanup` is described as 'archive tasks in the final status'. The cleanup moves finished tasks to the completed folder, and they appear on the Completed tab. Archiving is a different action, and archived tasks appear on the Archived tab. A person who reads 'archive' looks for the moved tasks in the wrong place. The empty Completed tab (BACK-1044) now sends people to this cleanup. Found in the review of BACK-1044.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The browser's cleanup dialog, its confirmation, its button and its result say that the tasks move to Completed, and none of them calls it archiving.
- [ ] #2 backlog cleanup's help, prompts and result lines, and any shipped guide that describes cleanup, use the same words.
- [ ] #3 Every interface language says the same.
- [ ] #4 Archiving a task (task archive and the Archived tab) keeps its own wording.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 bun run check:types passes when TypeScript touched
- [ ] #2 bun run check . passes when formatting/linting touched
- [ ] #3 bun test (or scoped test) passes
<!-- DOD:END -->
