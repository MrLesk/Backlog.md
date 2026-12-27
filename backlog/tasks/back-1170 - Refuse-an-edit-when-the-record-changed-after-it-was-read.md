---
id: BACK-1170
title: Refuse an edit when the record changed after it was read
status: Done
assignee:
  - '@claude'
created_date: '2026-12-27T15:06:39Z'
updated_date: '2026-12-27T15:56:04Z'
field_updated_at:
  content: '2026-12-27T15:56:04.033Z'
  status: '2026-12-27T15:56:04.032Z'
labels: []
dependencies: []
references:
  - https://github.com/MrLesk/Backlog.md/issues/1289
modified_files:
  - CLI-INSTRUCTIONS.md
  - src/cli.ts
  - src/core/backlog.ts
  - src/core/content-reader.ts
  - src/core/content-store.ts
  - src/core/document-adoption.ts
  - src/core/record-history.ts
  - src/core/task-detail.ts
  - src/core/task-fields.ts
  - src/core/task-identity-index.ts
  - src/core/task-loader.ts
  - src/core/upgrade-v1.ts
  - src/core/workspace-links.ts
  - src/file-system/operations.ts
  - src/formatters/decision-plain-text.ts
  - src/formatters/json-output.ts
  - src/formatters/task-plain-text.ts
  - src/guidelines/cli-instructions/records.md
  - src/guidelines/cli-instructions/task-execution.md
  - src/markdown/parser.ts
  - src/server/browser-export.ts
  - src/server/project.ts
  - src/server/record-responses.ts
  - src/server/record-routes.ts
  - src/test/cli-draft-edit.test.ts
  - src/test/cli-records-2-0.test.ts
  - src/test/cli-task-batch-edit.test.ts
  - src/test/content-store.test.ts
  - src/test/markdown.test.ts
  - src/test/server-records-2-0.test.ts
  - src/test/stable-read.test.ts
  - src/test/task-field-history.test.ts
  - src/test/tui-edit-outcome-notice.test.ts
  - src/test/web-draft-editing.test.tsx
  - src/test/web-records-2-0.test.tsx
  - src/test/web-task-details-demote.test.tsx
  - src/test/web-task-details-unsaved-navigation.test.tsx
  - src/test/workspace-records.test.ts
  - src/test/worktree-refresh.test.ts
  - src/types/index.ts
  - src/utils/revision.ts
  - src/utils/task-revision.ts
  - src/web/components/TaskDetails.tsx
  - src/web/components/TaskSession.tsx
  - src/web/lib/api.ts
priority: medium
type: feature
ordinal: 705000
workflow_history:
  - at: '2026-12-27T15:06:43Z'
    status: In Progress
  - at: '2026-12-27T15:33:17Z'
    checked: {ac: [1, 2, 3, 4, 5, 6, 7], dod: [1, 2, 3]}
  - at: '2026-12-27T15:56:04Z'
    from: In Progress
    status: Done
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
An edit that replaces text can remove newer text without a warning: a script or agent reads a record, somebody else changes it, and the script saves its older text. Issue https://github.com/MrLesk/Backlog.md/issues/1289 asks for a check in the CLI.

The browser forms already send a revision, but for a task it is the hash of one file. The task that people see can combine copies from several branches and worktrees. So the check misses a status change in another worktree, and it refuses a correct status edit forever when the newest text is on another branch.

Decisions by Alex (2026-12-27):
- One check in the core. The CLI and the browser both use it, for tasks, drafts, documents and decisions.
- It is optional. An edit without a revision overwrites, as today.
- The CLI flag is called --revision.
- Help and instructions recommend the flag.
- The last update time is not used as the revision. It counts only seconds, and an edit by hand does not change it.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 task edit, draft edit, doc edit and decision edit accept --revision and refuse the edit when the record changed after that revision was read. Nothing is written and the exit code is 1
- [x] #2 Without --revision every edit works as before
- [x] #3 The revision of a task covers the task as shown: a change of its text, status, assignee or labels in another branch or worktree changes it, and a new position on the board does not
- [x] #4 A status edit with the current revision is saved when the newest text of the task is on another branch
- [x] #5 task view, draft view, doc view and decision view show the revision in plain text and in JSON where the command has JSON output, and a saved edit prints the new one
- [x] #6 The browser uses the same revision and the same refusal for tasks, drafts, documents and decisions. Its notice about a newer version still appears, and quick changes such as moving a card still save without a revision
- [x] #7 Help of the four edit commands, backlog agent-instructions and CLI-INSTRUCTIONS.md explain the flag and recommend it for replacing text that was read earlier
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Give the two meanings two names: `Task.fileRevision` protects one file between a read and a write. `TaskDetail.revision` is the revision of the task as shown.
2. Put the hash, the check and the error in `src/utils/revision.ts`, for all record types.
3. Check a task under its lock against the shown task (`loadTaskForEdit`), before the assignment check. Check drafts, documents and decisions against their file.
4. Add `--revision` to the four edit commands and print the revision in the views and after an edit.
5. Use one conflict code and one helper in the server and the browser.
6. Explain the flag in the help, `CLI-INSTRUCTIONS.md` and the shipped guides.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
- `taskRevision` in `src/core/task-fields.ts` covers the text, status, assignee and labels of the shown task. Board position and times are left out.
- If the project settings hide branches (branch checks off or an age limit), an assignment or a new dependency still reads them. The revision always belongs to the task without the hidden branches, because that is the one the user read. As a result, a new dependency is no longer refused because of newer text on a branch that is too old to be shown.
- `doc view --plain` prints the revision to stderr, because stdout is the exact file.
- `getRevision` uses `Bun.CryptoHasher`. An import of `node:crypto` would add 500 KB to the browser bundle. The `--take-over` code uses the same helper and is now 12 characters long.
- `--check-ac` is not named as safe without the revision, because it uses item numbers that another edit can shift.
- The old file name `src/utils/task-revision.ts` is still in the Groma map. A scan also brings changes of other tasks, so it is not part of this change.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
`task edit`, `draft edit`, `doc edit` and `decision edit` accept an optional `--revision`. If the record changed after that revision was read, the edit is refused and nothing is written. Views and saved edits print the revision.

The core has one check (`src/utils/revision.ts`), and the CLI and the browser use it for all record types. The revision of a task belongs to the task as shown, also when its values come from several branches or worktrees. The hash of one file is now called `fileRevision` and only protects that file during a write.

Checked with the full test suite, with an edit of each of the 353 active tasks in a copy of this repository with 149 branches, and with the task and document forms in a browser.
<!-- SECTION:FINAL_SUMMARY:END -->
