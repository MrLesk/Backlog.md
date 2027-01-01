---
id: BACK-1184
title: Ignore empty Git placeholders above a Backlog project
status: Done
assignee:
  - '@codex'
created_date: '2027-01-01T22:41:38Z'
updated_date: '2027-01-01T22:49:12Z'
field_updated_at:
  content: '2027-01-01T22:49:12.667Z'
  status: '2027-01-01T22:49:12.667Z'
labels: []
dependencies: []
references:
  - https://github.com/MrLesk/Backlog.md/issues/1477
  - src/file-system/operations.ts
modified_files:
  - src/test/cli-task-list.test.ts
  - src/file-system/operations.ts
type: bug
ordinal: 714000
workflow_history:
  - at: '2027-01-01T22:41:40Z'
    status: In Progress
  - at: '2027-01-01T22:49:12Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
A sandbox can leave an empty .git entry in a parent folder. Task commands in a project without Git then stop with a shared lock error even when reading records.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Task list and view work beneath empty .git placeholders when the project has no repository.
- [x] #2 Real repositories retain shared checkout locks. Broken or unreadable checkout metadata still blocks unsafe writes and the error identifies the relevant .git entry.
- [x] #3 Projectless terminal and browser startup still offer setup and reopening, and plain commands stay in their current folder.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Cover task commands beneath empty parent entries and capture the failure before changing discovery.
2. Skip only confirmed empty parent placeholders in checkout detection and identify the problematic path on failure. Preserve Git discovery and locking for real checkouts.
3. Exercise task reads, shared locks and the existing projectless terminal, plain CLI and browser flows.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Before the change both empty-parent cases failed on task list. A damaged parent also produced an error with no .git path. All three CLI regressions now pass. Additional temporary checkouts confirmed that unreadable metadata, a broken worktree pointer, explicit GIT_DIR and an empty gitfile hiding a real checkout refuse allocation without writing a task.

109 tests passed across eight focused CLI, browser, checkout and locking suites. In a separate temporary project below an empty .git, the terminal and browser both reopened the last project and left the launch folder empty. Plain commands stayed local. Type checks, lint, formatting and Code Hygiene on changed lines passed.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
A failed Git lookup permits filesystem locks only when all the .git entries above the project are empty placeholders. Successful Git discovery and projectless startup are unchanged. Errors point to the checkout metadata that needs attention.
<!-- SECTION:FINAL_SUMMARY:END -->
