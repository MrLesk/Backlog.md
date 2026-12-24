---
id: BACK-1129
title: Require a refresh before saving a changed document or decision in the browser
status: Done
assignee:
  - '@claude'
created_date: '2026-12-24T20:18:21Z'
updated_date: '2026-12-24T20:58:44Z'
field_updated_at:
  status: '2026-12-24T20:44:32.677Z'
  assignee: '2026-12-24T20:18:38.860Z'
  content: '2026-12-24T20:58:44.723Z'
labels: []
dependencies: []
modified_files:
  - groma/systems/backlog-md/containers/web-ui/components/ui-controls.md
  - src/core/backlog.ts
  - src/file-system/operations.ts
  - src/markdown/parser.ts
  - src/server/browser-export.ts
  - src/server/record-routes.ts
  - src/test/server-records-2-0.test.ts
  - src/test/web-markdown-editor-and-panel.test.tsx
  - src/test/web-records-2-0.test.tsx
  - src/types/index.ts
  - src/utils/task-revision.ts
  - src/web/components/DecisionDetail.tsx
  - src/web/components/DecisionEditor.tsx
  - src/web/components/DocumentationDetail.tsx
  - src/web/components/MarkdownEditor.tsx
  - src/web/components/NewerVersionNotice.tsx
  - src/web/components/TaskDetails.tsx
  - src/web/i18n/locales/de.ts
  - src/web/i18n/locales/en.ts
  - src/web/i18n/locales/es.ts
  - src/web/i18n/locales/fr.ts
  - src/web/i18n/locales/it.ts
  - src/web/i18n/locales/ja.ts
  - src/web/i18n/locales/ko.ts
  - src/web/i18n/locales/pt-BR.ts
  - src/web/i18n/locales/zh-CN.ts
  - src/web/lib/api.ts
type: bug
ordinal: 690000
workflow_history:
  - at: '2026-12-24T20:18:23Z'
    status: To Do
  - at: '2026-12-24T20:18:38Z'
    from: To Do
    status: In Progress
  - at: '2026-12-24T20:44:32Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3, 4, 5, 6], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The browser can remove text that another program added to a document or a decision while its page was open. To see it: open a document, press Edit and type something, add a line to the same file with another program, press Save. The page says "saved successfully" and the added line is gone. A decision loses the line when it is in a section that was edited. A document can lose text even when nothing was typed: two outside changes arrive while the page is in edit mode, and Save removes the second one.

BACK-805 solved this for tasks and drafts with a notice and a refused save. It did not mention documents and decisions, and no reason was recorded for leaving them out. Alex confirmed on 2026-12-24 that they follow the same rule: the check covers the whole file, and the two versions are never merged automatically.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 A document or decision that changes while text is typed in the browser shows that a newer version is available, keeps the typed text and blocks Save until the person chooses Refresh and discard edits
- [x] #2 Refresh and discard edits shows the newest version, which can then be edited and saved
- [x] #3 The server answers an outdated save with 409 before it writes anything, also when the live update has not reached the page yet
- [x] #4 Own saves, a second save from the same page and a label change while text is typed show no false notice
- [x] #5 A document in edit mode with nothing typed keeps following the file
- [x] #6 CLI edits and API calls that do not send the version they read work as before
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Add server and page tests and see them fail.
2. Give documents and decisions the `revision` that tasks have: the parser sets it, and a save sets the new one.
3. Compare `expectedRevision` in core under the record lock, before anything is written. The server answers 409.
4. Move the notice of the task page into one component and use it on the document and the decision page. Typed text belongs to the version it was typed on. While a newer version exists, Save is off. After a refused save the page reads the file again.
5. Do not treat text that the page puts into the editor as typed text.
6. Check types, Biome, all tests, and the three steps in the browser with a compiled build.

Left out on purpose: a change that lands between the last read of a save and its write (13 to 36 ms measured) can still be lost. Tasks close this with a second check in `saveTask` (BACK-956).
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
BACK-805 built this protection for tasks and drafts. Documents and decisions now use the same hash of the file text, the same 409 answer and the same notice.

- Typed text belongs to the version it was typed on. When the page knows a newer version, Save is off. A document with nothing typed keeps following the file. A decision also shows the notice with nothing typed, as a task does.
- The 409 for a changed file carries the code `RECORD_CHANGED`, as tasks have `TASK_CHANGED`. Only then the page reads the file again, because the live update may not have arrived yet. Another refusal, for example because another process holds the lock, only shows its message.
- `MarkdownEditor` reported text that the page put into it as typed text. After the first outside change a document therefore stopped following the file, although nobody had typed. The editor also converts Windows line endings, and that alone counted as typing. Now it converts the text before it compares.
- Labels are part of the document file. After this page saved a label, typed text belongs to the version with that label.
- `saveDocument` and `saveDecision` set the new `revision` on the record, as `saveTask` does. Core puts that record in the live store. With the old value there, open pages would hear about each document edit three times instead of twice (measured).
- Both pages tell `MarkdownEditor` whether there are unsaved edits (`dirty`). It compared with the text it was opened with, so after "Refresh and discard edits" a reload of the page still warned about unsaved changes.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
A browser save of a document or a decision no longer removes text that another program added after the page was opened. When the file changes while text is typed, the page says that a newer version is available, keeps the typed text and turns Save off until the person chooses "Refresh and discard edits". The server also refuses an outdated save with 409 before it writes anything, so a save that is faster than the live update is safe too.

Documents and decisions now have the `revision` that tasks have. An update can send it back as `expectedRevision`, and core compares it under the record lock. The CLI sends none and works as before.

Verified:
- 11 new tests pass. 10 of them fail without the change. The other one guards behaviour that already worked.
- Type check, Biome and the full test suite pass.
- A compiled build in a scratch project, in the browser: the reported steps for a document and a decision, two saves in a row, a label change while text is typed, a document with nothing typed (also with Windows line endings), a save before the live update arrived, and the records of a workspace.
- CLI output, CLI edits and the static export are the same as on main.
- 600 random sequences of typing, outside changes, saves, label changes and refreshes on both pages: no outside line lost, no typed text lost, no false notice. The same check fails on main.

Limits:
- The check covers the whole file, as for tasks. A change in another section of a decision also asks for a refresh.
- A change that lands between the last read of a save and its write can still be lost (see the plan).
<!-- SECTION:FINAL_SUMMARY:END -->
