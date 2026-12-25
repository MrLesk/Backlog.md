---
id: BACK-1062
title: Remove a deleted document or decision from the records that name it
status: Done
assignee:
  - '@claude'
created_date: '2026-12-15T22:38:38Z'
updated_date: '2026-12-16T08:12:11Z'
field_updated_at:
  status: '2026-12-16T02:43:00.542Z'
  assignee: '2026-12-16T02:43:00.542Z'
  content: '2026-12-16T08:12:11.812Z'
labels: []
dependencies:
  - BACK-1060
references:
  - src/core/backlog.ts
  - src/utils/record-reference.ts
modified_files:
  - CLI-INSTRUCTIONS.md
  - src/cli.ts
  - src/core/backlog.ts
  - src/core/milestones.ts
  - src/core/workspace-links.ts
  - src/file-system/operations.ts
  - src/guidelines/cli-instructions/records.md
  - src/server/project.ts
  - src/server/record-routes.ts
  - src/test/cli-decision-archive.test.ts
  - src/test/cli-doc-restore-delete.test.ts
  - src/test/cli-task-delete.test.ts
  - src/test/decision-supersession.test.ts
  - src/test/server-drafts-endpoint.test.ts
  - src/test/web-draft-editing.test.tsx
  - src/test/web-records-2-0.test.tsx
  - src/test/web-task-details-demote.test.tsx
  - src/test/workspace-records.test.ts
  - src/ui/task-lifecycle.ts
  - src/ui/views/decisions-view.ts
  - src/ui/views/docs-view.ts
  - src/ui/views/drafts-view.ts
  - src/utils/task-links.ts
  - src/web/App.tsx
  - src/web/components/DecisionDetail.tsx
  - src/web/components/DocumentationDetail.tsx
  - src/web/components/RecordArchive.tsx
  - src/web/components/WorkspacePage.tsx
  - src/web/components/WorkspaceRecords.tsx
  - src/web/lib/api.ts
type: bug
ordinal: 641000
workflow_history:
  - at: '2026-12-15T22:38:42Z'
    status: To Do
  - at: '2026-12-16T02:43:00Z'
    from: To Do
    status: Done
    checked: {ac: [1, 2, 3, 4, 5, 6, 7], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Deleting a document or decision frees its ID, but tasks, drafts and other decisions keep naming it. Today the command lists only tasks that name the file by path, and misses the usual entry, the bare ID. The next document or decision created takes the same ID, so tasks show the wrong document, and a superseded decision is shown as replaced by an unrelated one. Delete should remove the record from the records that name it and say which ones it changed. Archive and restore keep the ID and stay as they are. Links written in Markdown bodies and the 'Decision:' line of an answered question stay as they are; the answer already shows that the decision is unavailable.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 After backlog doc delete, no task (board, completed or archived) or draft (active or archived) keeps a Documentation or References entry that names the deleted document by ID or by path.
- [x] #2 After backlog decision delete, no task or draft keeps the decision in Decisions, Documentation or References, and a decision that named it as its replacement keeps its superseded status and loses only the link.
- [x] #3 In a workspace, entries in other projects that name the deleted record with its project (for example `storefront-web::decision-2`) are removed too, as workspace moves already rewrite links in every project, and the command names each project and record it changed.
- [x] #4 The command prints the records it changed in the same form as backlog task delete, and the terminal UI and the browser report the same records; archive and restore output is unchanged.
- [x] #5 A document or decision created after the delete with the same ID is named by none of the records that named the deleted one.
- [x] #6 With auto_commit on, the deletion and the changed records are one commit.
- [x] #7 Help for doc delete and decision delete, CLI-INSTRUCTIONS.md and the shipped records guide describe the new behaviour instead of 'printed, not changed'.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Move the entry matcher of workspace moves into src/utils/task-links.ts (contentRecordEntryTail) and add withoutContentRecordLinks, so a move and a delete agree on which entries name a document or decision.
2. Add a "content" kind to the shared vacated-ID step: it also collects the decisions whose superseded_by names a deleted decision, locks them with the tasks and drafts, and writes them in place.
3. Rewrite Core.deleteContentRecord on the step: clean, unlink, then commit the deletion and every changed record together; then clean the other workspace projects. After the unlink, failures follow task delete's deleteState pattern.
4. Report the cleanup on every surface: CLI lines as task delete prints them, the server delete response, the terminal UI notices and the browser toast from the record pages.
5. Rename the task-only names of the shared step to record names, and update help, the records guide and CLI-INSTRUCTIONS.md.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
- One matcher: contentRecordEntryTail (src/utils/task-links.ts) decides whether an entry in documentation, decisions or references names a document or decision, by ID, by path (with or without ./ and an #anchor) or by project::ID. Workspace moves use it to rewrite an entry and delete uses it to remove one, so the two cannot disagree. URLs, absolute paths and other IDs such as doc-12 are kept.
- A decision whose superseded_by names the deleted decision loses only that field and keeps its status. It is written in place under its decision lock, like the cleaned tasks. A decision whose ID several files claim keeps the link and is printed as not cleaned, the same identity rule as tasks and drafts.
- Only structured fields change. Links written in bodies and the Decision: line of an answered question stay as they are (maintainer decision of 2026-12-15).
- Workspace: entries in other projects that name the record as project::id are removed after the local delete has released its locks, because the allocator lock is a file lock and is not re-entrant; nesting the projects' locks could deadlock. Each other project with auto_commit gets its own commit, "backlog: Remove references to api::decision-1", as workspace moves commit each project. The output names other projects' records as store::TASK-1 and the root project's as .::TASK-1.
- The deleting project gets one commit with the deletion and its changed records. A failed commit after the unlink is now a ChangeNotCommittedError marked with deleteState, as task delete does; the message is unchanged.
- Renames, so the shared step's names say record: cleanedTaskIds to cleanedRecordIds, withoutVacatedTaskLinks to withoutTaskOrDraftLinks, VacatedTaskResult to TaskDeletionResult, and the web TaskVacancyResponse to RecordVacancyResponse.
- Archive and restore output is unchanged: they still print the records whose documentation names the moved file.
- Terminal UI: the docs and decisions views show "Deleted doc-1." and the cleanup line on two rows, and "Document not found: doc-1" or "Decision not found: decision-1" when the record is already gone.
- Browser: useArchivedRecordActions takes the reporter as its last, required parameter, and onRestored is now required too. With an optional onRestored before it, the existing callers would still compile while passing their restore callback as the reporter. App passes the reporter to the document and decision pages and WorkspacePage passes it to the workspace records page.
- Verified the terminal UI in a pseudo-terminal (decision delete: "Removed references to decision-1 from TASK-1, decision-2"; doc delete: "Removed references to doc-1 from TASK-1, TASK-2") and the browser on a scratch server (the toast read "Removed references to doc-1 from TASK-1, TASK-2" after the page returned to the list; the files on disk lost the links and decision-2 kept its status).
- Follow-up BACK-1071: a delete that fails partway does not yet name the records it already changed.

Integrated the workspace cleanup notice with the parent project record navigation check. Types, Biome and 237 focused tests passed, including workspace records and the browser.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Deleting a document or decision now removes it from the records that name it, so a document or decision created later with the same ID is not named by them. Tasks (board, completed and archived) and drafts (active and archived) lose Documentation, Decisions and References entries that name it by ID, path or project::ID. A decision that named a deleted decision as its replacement loses only superseded_by and keeps its status. In a workspace, other projects that name it as project::ID are cleaned too, with one commit per project. The CLI prints the changed records in the same form as task delete, and the terminal UI and browser show the same lines. With auto_commit the deletion and its changed records are one commit. Bodies and an answered question's Decision: line stay as they are. Help, the records guide and CLI-INSTRUCTIONS.md describe the new behaviour.
<!-- SECTION:FINAL_SUMMARY:END -->
