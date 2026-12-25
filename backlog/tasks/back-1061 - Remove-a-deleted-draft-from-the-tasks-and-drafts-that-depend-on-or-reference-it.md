---
id: BACK-1061
title: >-
  Remove a deleted draft from the tasks and drafts that depend on or reference
  it
status: Done
assignee:
  - '@claude'
created_date: '2026-12-15T22:38:34Z'
updated_date: '2026-12-16T08:15:29Z'
field_updated_at:
  status: '2026-12-16T01:54:24.148Z'
  assignee: '2026-12-16T01:54:24.148Z'
  content: '2026-12-16T08:15:29.242Z'
labels: []
dependencies:
  - BACK-1060
references:
  - src/core/backlog.ts
  - src/server/project.ts
modified_files:
  - CLI-INSTRUCTIONS.md
  - src/cli.ts
  - src/core/backlog.ts
  - src/file-system/operations.ts
  - src/guidelines/cli-instructions/records.md
  - src/server/project.ts
  - src/test/cli-task-delete.test.ts
  - src/test/server-drafts-endpoint.test.ts
  - src/test/web-draft-editing.test.tsx
  - src/ui/views/drafts-view.ts
  - src/utils/task-links.ts
  - src/web/App.tsx
  - src/web/components/DraftsList.tsx
  - src/web/components/TaskDetails.tsx
  - src/web/lib/api.ts
type: bug
ordinal: 640000
workflow_history:
  - at: '2026-12-15T22:38:38Z'
    status: To Do
  - at: '2026-12-16T01:54:24Z'
    from: To Do
    status: Done
    checked: {ac: [1, 2, 3, 4, 5], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
A task or draft can depend on or reference a draft. Deleting that draft leaves the dependency behind, and the next draft created takes the same ID. The dependent task then shows "unknown task ID" or points at an unrelated draft. Task delete already removes such links and reports them, and draft delete should do the same.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 After backlog draft delete, no task on the board, no completed or archived task and no draft, active or archived, keeps a dependency or reference to the deleted draft.
- [x] #2 The command prints the records it changed in the same form as backlog task delete, and the terminal UI and the browser report the same records.
- [x] #3 A draft created after the delete with the same ID is not a dependency of any record.
- [x] #4 With auto_commit on, the deletion and the changed records are one commit.
- [x] #5 The shipped records guide says that draft delete removes these links.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Add a draft kind to the shared vacated-ID step from BACK-1059 and BACK-1060. Tasks and drafts share one link remover; the vacated draft file is locked with the records it cleans.
2. Rewrite Core.deleteDraft on the step: clean, unlink, then commit the draft file and every changed record together; after the unlink, failures follow the deleteState pattern through appliedDeletionError. Return the cleanup report instead of a boolean.
3. Report the cleanup on every surface: CLI lines as task delete prints them, the terminal UI drafts notice, the server draft delete response, and the browser notice from the Drafts page and the draft detail view.
4. Describe it in draft delete help, the shipped records guide and CLI-INSTRUCTIONS.md.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
- A dependency written by hand as a bare number, such as "3", names TASK-3 in the dependency views and in the server rule for task routes. taskIdsEqual("3", "DRAFT-3") is true, so the shared remover now treats a bare-number dependency as never naming a draft (dependencyNamesId in src/utils/task-links.ts). Without that rule the regression test fails: deleting DRAFT-3 removed a dependency on TASK-3.
- Draft IDs are allocated from local files only, so draft delete is not added to the records guide sentence that promises an ID is released once no branch or worktree holds the record; it has its own sentence.
- fs.deleteArchivedDraft is removed; core finds, locks and unlinks the draft as part of the cleanup step.
- Core.deleteDraft returns the deleted draft's own ID (from its file name), and the CLI and terminal UI print that ID, so `draft delete Draft-03` prints DRAFT-3. The terminal drafts view shows "Draft X not found." when the delete finds no draft.
- The TaskDetails.tsx change is one small hunk in handleDelete, about 35 lines from the nearest hunk of the open web redesign in the main checkout.
- Verified the terminal UI in a pseudo-terminal (notice on two rows: Deleted DRAFT-1. / Removed references to DRAFT-1 from TASK-1, DRAFT-2; the footer breaks rows at line breaks) and the browser on a scratch server, from the Drafts page and from the draft detail view.
- Follow-up, not in scope: in the terminal drafts view, pressing y to confirm a delete also runs the y (copy ID) binding, which copies the draft ID to the clipboard; handleYank does not check for an open dialog.

Reproduced a silent skip when a second draft stored the vacated ID under a different filename. The scan now skips only the selected file. The drifting draft is reported and left unchanged. Types, Biome and 60 focused tests passed.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Deleting an archived draft now removes the dependencies and references that tasks and drafts hold to it, on the board, completed, archived and in both draft folders, using the shared vacated-ID step. The CLI, terminal UI and browser report the changed records in the same words as task delete, a new draft that gets the same ID is nobody's dependency, and with auto_commit the deletion and changed files are one commit. A bare-number dependency keeps naming its task. Help, the records guide and CLI-INSTRUCTIONS.md say so.
<!-- SECTION:FINAL_SUMMARY:END -->
