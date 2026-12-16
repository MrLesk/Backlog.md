---
id: BACK-1044
title: Say what is missing on empty Completed and Archived task tabs
status: Done
assignee:
  - '@claude'
created_date: '2026-12-15T22:23:36Z'
updated_date: '2026-12-16T02:40:01Z'
field_updated_at:
  status: '2026-12-16T02:26:27.324Z'
  assignee: '2026-12-16T02:21:59.292Z'
  content: '2026-12-16T02:40:01.409Z'
labels: []
dependencies: []
references:
  - src/web/components/TaskList.tsx
  - src/web/components/TasksPage.tsx
modified_files:
  - src/web/components/TaskList.tsx
  - src/web/components/TasksPage.tsx
  - src/test/web-tasks-page.test.tsx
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
ordinal: 623000
workflow_history:
  - at: '2026-12-15T22:23:37Z'
    status: To Do
  - at: '2026-12-16T02:21:59Z'
    from: To Do
    status: In Progress
  - at: '2026-12-16T02:26:25Z'
    checked: {ac: [1, 2, 3, 4, 5], dod: [1, 2, 3]}
  - at: '2026-12-16T02:26:27Z'
    from: In Progress
    status: Done
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
In the browser task list, the Completed and Archived tabs say No tasks yet when they are empty, even in a project with many tasks. Completed lists tasks moved off the board by cleanup, not tasks with a Done status, so a project with Done tasks on the board often shows an empty Completed tab. The current text tells people their project is empty.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 An empty Completed tab says no tasks have been completed off the board and names the cleanup that moves finished tasks there
- [x] #2 An empty Archived tab says there are no archived tasks
- [x] #3 The Active tab keeps No tasks yet
- [x] #4 Every interface language has both texts
- [x] #5 A test covers the empty Completed tab
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. TaskList takes the open tab as recordState (the shared TaskRecordState type) and picks its empty text from one map by tab: Active keeps tasks.noTasksYet, Completed shows tasks.noCompletedTasks, Archived shows tasks.noArchivedTasks.
2. TasksPage passes its recordState to TaskList (one line; the file is in another agent's open work).
3. Add both keys to all nine locales. The Completed text names the cleanup with the words of its button, cleanup.buttonLabel (Clean up old tasks in English), which runs the same cleanup as backlog cleanup.
4. Test in src/test/web-tasks-page.test.tsx: an empty Completed tab names the cleanup and an empty Archived tab says there are no archived tasks, neither says No tasks yet. Show it failing before the change.
5. Type check, bun run check ., focused DOM tests, codehygiene, browser check on a playground copy.
<!-- SECTION:PLAN:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Empty Completed and Archived tabs of the browser task list now say what is missing there instead of No tasks yet.

- TaskList takes the open tab as recordState (the shared TaskRecordState type) and picks its empty text from one map, EMPTY_LIST_TEXT. Active keeps tasks.noTasksYet.
- Completed says: No finished tasks have been moved off the board yet. Use “{cleanup}” to move them here. {cleanup} is filled in with the cleanup button's label (Clean up old tasks), so the text and the button cannot drift apart. Every language quotes the label, so the sentence still reads if the label is renamed.
- Archived says No archived tasks.
- TasksPage passes its recordState to TaskList (one line).
- Both texts are in all nine languages, each in its file's quote style and form of address.

Verification: a new test in src/test/web-tasks-page.test.tsx checks an empty Active tab keeps No tasks yet, an empty Completed tab names the cleanup, and an empty Archived tab says No archived tasks. It failed on the old code. Type check, bun run check . and the 41 Tasks page tests pass. A playground copy showed both tabs in English, French and Japanese and at phone width; a scratch render check filled {cleanup} correctly in every language.

Not verified: native speakers have not reviewed the eight translations.
<!-- SECTION:FINAL_SUMMARY:END -->
