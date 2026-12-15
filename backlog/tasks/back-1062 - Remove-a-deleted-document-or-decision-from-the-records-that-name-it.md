---
id: BACK-1062
title: Remove a deleted document or decision from the records that name it
status: To Do
assignee: []
created_date: '2026-12-15T22:38:38Z'
labels: []
dependencies:
  - BACK-1060
references:
  - src/core/backlog.ts
  - src/utils/record-reference.ts
type: bug
ordinal: 641000
workflow_history:
  - at: '2026-12-15T22:38:42Z'
    status: To Do
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Deleting a document or decision frees its ID, but tasks, drafts and other decisions keep naming it. Today the command lists only tasks that name the file by path, and misses the usual entry, the bare ID. The next document or decision created takes the same ID, so tasks show the wrong document, and a superseded decision is shown as replaced by an unrelated one. Delete should remove the record from the records that name it and say which ones it changed. Archive and restore keep the ID and stay as they are. Links written in Markdown bodies and the 'Decision:' line of an answered question stay as they are; the answer already shows that the decision is unavailable.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 After backlog doc delete, no task (board, completed or archived) or draft (active or archived) keeps a Documentation or References entry that names the deleted document by ID or by path.
- [ ] #2 After backlog decision delete, no task or draft keeps the decision in Decisions, Documentation or References, and a decision that named it as its replacement keeps its superseded status and loses only the link.
- [ ] #3 In a workspace, entries in other projects that name the deleted record with its project (for example `storefront-web::decision-2`) are removed too, as workspace moves already rewrite links in every project, and the command names each project and record it changed.
- [ ] #4 The command prints the records it changed in the same form as backlog task delete, and the terminal UI and the browser report the same records; archive and restore output is unchanged.
- [ ] #5 A document or decision created after the delete with the same ID is named by none of the records that named the deleted one.
- [ ] #6 With auto_commit on, the deletion and the changed records are one commit.
- [ ] #7 Help for doc delete and decision delete, CLI-INSTRUCTIONS.md and the shipped records guide describe the new behaviour instead of 'printed, not changed'.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 bun run check:types passes when TypeScript touched
- [ ] #2 bun run check . passes when formatting/linting touched
- [ ] #3 bun test (or scoped test) passes
<!-- DOD:END -->
