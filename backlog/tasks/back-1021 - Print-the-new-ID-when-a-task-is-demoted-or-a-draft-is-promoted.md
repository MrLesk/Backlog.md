---
id: BACK-1021
title: Print the new ID when a task is demoted or a draft is promoted
status: Done
assignee:
  - '@claude'
created_date: '2026-12-15T21:52:37Z'
updated_date: '2026-12-15T22:49:25Z'
field_updated_at:
  status: '2026-12-15T22:49:25.274Z'
  assignee: '2026-12-15T22:25:58.134Z'
  content: '2026-12-15T22:49:25.274Z'
labels: []
dependencies: []
references:
  - src/cli.ts
  - src/core/backlog.ts
modified_files:
  - src/test/cli-task-state.test.ts
  - src/core/backlog.ts
  - src/cli.ts
  - src/server/project.ts
  - src/ui/task-viewer-with-search.ts
  - src/ui/views/drafts-view.ts
  - src/test/filesystem.test.ts
  - src/test/core.test.ts
  - src/test/worktree-task-id-allocation.test.ts
  - src/test/cli-draft-edit.test.ts
type: enhancement
ordinal: 600000
workflow_history:
  - at: '2026-12-15T21:52:38Z'
    status: To Do
  - at: '2026-12-15T22:25:58Z'
    from: To Do
    status: In Progress
  - at: '2026-12-15T22:49:25Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3, 4, 5, 6], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Demoting a task gives it a draft ID, and promoting a draft gives it a task ID. `backlog task demote` and `backlog draft promote` confirm with the old ID only, so the next command on that record fails with "not found" and the caller has to list records and match titles. A round trip can turn CHK-1 into CHK-4 without either command saying so. Every other command that creates a record or changes its ID prints the new ID. Short confirmations are deliberate (BACK-899), but the new ID is the one fact the caller cannot know.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 `backlog task demote <id>` prints the ID the record now has as a draft.
- [x] #2 `backlog draft promote <id>` prints the ID the record now has as a task.
- [x] #3 The ID printed by each command can be passed to `draft view` or `task view` right away.
- [x] #4 Each confirmation names both IDs on one line and still starts with the words it starts with today.
- [x] #5 `backlog task demote --help` says that the task gets a draft ID.
- [x] #6 A test runs both commands and reads the record back by the printed ID.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Core: promoteDraft returns the promoted task (null when no draft file matches) and demoteTask returns the new draft with cleanedTaskIds (null when the task is not found), instead of throwing the new record away. VacatedTaskResult stays for deleteTask.
2. CLI: task demote prints "Demoted task <old> to draft <new>", draft promote prints "Promoted draft <old> to task <new>"; task demote --help gets a note that the task gets the next draft ID, mirroring the promote note.
3. Adapt the other callers (server handlers, TUI demote) to the new return values without changing their output or HTTP responses. References to the old ID are out of scope.
4. Tests: one CLI flow test that demotes and promotes and reads each record back by the printed ID (fails before the change); mechanical updates of core tests that asserted the old return values.
5. Checks: types, biome, focused and full tests, codehygiene on changed lines.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Core now returns the record it already built: promoteDraft gives the promoted task (null when no draft matches) and demoteTask gives { draft, cleanedTaskIds } (null when no task matches). VacatedTaskResult stays for deleteTask only. The server handlers and the TUI demote and promote callers only switched to the null check; their responses and notices are unchanged, and references to the old ID are untouched.

Evidence: the new CLI test in src/test/cli-task-state.test.ts failed before the change (stdout was "Demoted task TASK-1") and passes after. Manual run in a scratch project: "Demoted task TASK-1 to draft DRAFT-1" with the cleanup line still on its own line, "Promoted draft DRAFT-1 to task TASK-3", both IDs open with draft view and task view; not-found paths unchanged (exit 1). task demote --help shows the new note. Checks: check:types and check . clean; focused tests 244 pass; full suite 1890 pass, only the 3 known environment-only failures in scripts/update-nix.test.cjs (a first full run also had two watcher timeouts in core-records-lifecycle and content-store that passed alone and in the rerun).
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
backlog task demote and backlog draft promote now name the new ID: "Demoted task TASK-1 to draft DRAFT-1" and "Promoted draft DRAFT-1 to task TASK-3", keeping the old line as the prefix. Core promoteDraft and demoteTask return the new record instead of a boolean or success flag, so the CLI prints what core allocated. task demote --help notes that the task gets the next draft ID. A CLI flow test demotes and promotes and views each record by the printed ID. TUI notices and the web response still do not name the new ID (possible follow-up); references to the old ID are handled separately.
<!-- SECTION:FINAL_SUMMARY:END -->
