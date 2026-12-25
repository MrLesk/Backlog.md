---
id: BACK-1063
title: Point references at the new ID when a task is demoted or a draft is promoted
status: Done
assignee:
  - '@codex'
created_date: '2026-12-15T22:38:43Z'
updated_date: '2026-12-16T08:27:24Z'
field_updated_at:
  status: '2026-12-16T08:27:24.289Z'
  assignee: '2026-12-16T08:16:16.025Z'
  content: '2026-12-16T08:27:24.289Z'
labels: []
dependencies:
  - BACK-1059
  - BACK-1021
references:
  - src/core/backlog.ts
  - src/utils/task-links.ts
modified_files:
  - src/test/cli-task-delete.test.ts
  - src/utils/task-links.ts
  - src/core/backlog.ts
  - src/cli.ts
  - src/guidelines/cli-instructions/records.md
  - src/test/server-drafts-endpoint.test.ts
  - src/test/web-draft-editing.test.tsx
  - src/server/project.ts
  - src/web/lib/api.ts
  - src/web/components/DraftsList.tsx
  - src/web/components/TaskDetails.tsx
  - src/ui/views/drafts-view.ts
  - src/utils/prefix-config.ts
  - src/core/task-detail.ts
  - src/ui/task-viewer-with-search.ts
type: bug
ordinal: 642000
workflow_history:
  - at: '2026-12-15T22:38:47Z'
    status: To Do
  - at: '2026-12-16T08:16:16Z'
    from: To Do
    status: In Progress
  - at: '2026-12-16T08:27:24Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3, 4, 5, 6], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Demoting a task or promoting a draft gives it a new ID. Today demote removes every dependency and reference to the old ID, so dependent tasks silently become ready, and promote leaves them behind, so the next draft created with that ID takes them over. The maintainer decided on 2026-12-15 that references follow the record to its new ID both ways, so a dependent task stays blocked by the same work.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 After a task is demoted, every task and draft (active, completed or archived) that depended on or referenced it names the new draft ID instead.
- [x] #2 After a draft is promoted, every task and draft that depended on or referenced it names the new task ID instead.
- [x] #3 Every way to demote or promote (the commands, `task edit --status`, the terminal UI and the browser) goes through one core step and reports the records it changed in the same form as task delete.
- [x] #4 A record created later with the old ID is named by none of those records.
- [x] #5 With auto_commit on, the move and the changed records are one commit.
- [x] #6 The demote and promote help and the shipped records guide say that references follow the record to its new ID.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Retarget exact references and dependencies in the locked task and draft transition. Share the move result across direct commands, status edits, HTTP, terminal and browser notices. Test ID reuse, archived and completed records, Git commits, and shipped help.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
From the BACK-1021 review (2026-12-15): demoteTask returns a result object while promoteDraft returns the bare Task, and a module-local TaskDemotionResult sits next to TaskEditResult. When references start following the new ID, give demote and promote one result type that names the new record and the records changed.

Reproduced missing dependencies after demotion, missing status-edit reports, missing browser notices and a draft blocker shown as an unknown task. The regressions pass. A fresh compiled project with the ORB prefix showed the draft as a blocker. The waiting task became ready only after the promoted record was completed. Its prose stayed unchanged. Tested both action notices in Chrome against the compiled app. Help and agent-instructions records name both moves. Each move saved all linked files in one commit and old IDs could be reused safely.

Verification passed for types, Biome, code hygiene, independent reviews, build, compiled smoke, 1,736 isolated tests, 287 browser tests, all 13 interactive tests run separately, and six terminal tests against the binary. After the last alias refinements the 96 affected tests and both compiled browser actions passed.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Demotion, promotion and status edits move dependencies and exact references to the new ID. Commands, terminal views and browser actions name changed and skipped records. Linked tasks stay blocked while their prerequisite is a draft. The allocator and record locks cover the move, link updates and single auto-commit.
<!-- SECTION:FINAL_SUMMARY:END -->
