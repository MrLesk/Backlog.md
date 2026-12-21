---
id: BACK-755
title: Reuse task summaries for single-task commands
status: Done
assignee:
  - '@codex'
created_date: '2026-10-11T20:02:00Z'
updated_date: '2026-12-21T00:02:02Z'
field_updated_at:
  status: '2026-12-21T00:02:02.381Z'
  assignee: '2026-12-20T23:30:15.999Z'
  content: '2026-12-21T00:02:02.381Z'
labels: []
dependencies:
  - BACK-754
  - BACK-719
references:
  - src/core/backlog.ts
  - src/file-system/operations.ts
  - src/utils/task-path.ts
  - commands
  - core
modified_files:
  - src/test/cli-task-state.test.ts
  - src/file-system/operations.ts
  - src/core/backlog.ts
  - src/cli.ts
  - src/file-system/stable-read.ts
  - src/core/task-identity-index.ts
  - src/utils/task-builders.ts
  - src/test/task-field-history.test.ts
priority: medium
type: enhancement
ordinal: 373000
workflow_history:
  - at: '2026-12-20T23:30:15Z'
    from: To Do
    status: In Progress
  - at: '2026-12-21T00:02:02Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3, 4, 5], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
In v2.0.3 a single task view parsed every task body. An edit scanned all records three times, archive four times and demotion five times. Build on BACK-754 to use summaries for identity, readiness, dependencies, subtasks and cleanup. Read complete details for the selected task and any records that must be written, under their locks. Preserve errors, branch settings and live file checks.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 View, edit, archive and demote each make one task scan in a stable project. Count scans and verify that unrelated task bodies are skipped. A change during the command can require a fresh scan.
- [x] #2 Measure the 5× task view goal against v2.0.3 on the same 10,000-task checkout. Record both times and report any shortfall before release.
- [x] #3 Keep the same exit codes and messages for missing, invalid, ambiguous, archived and branch-only records, including numeric aliases.
- [x] #4 Use the same identity rules for working-copy lookups. Preserve lock order, fresh reads of affected files, branch verification and link cleanup.
- [x] #5 Preserve plain and JSON task details, readiness, dependency graphs, subtasks, completed tasks and archives.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes
- [x] #2 bun run check passes
- [x] #3 bun run test or relevant focused tests pass
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Measure the supported CLI commands on isolated projects and keep error output from v2.0.3 for comparison.
2. Share a working-copy lookup for single-task writes. Resolve identity from the summary index under the existing locks, handle renamed and damaged records, and return the archive destination directly.
3. Reuse the locked summary set for demotion, dependency checks and link cleanup. Read affected records again after locking them and retry if the project changes.
4. Check concurrency, aliases, branch history, output, scan counts and native timings. Review before merging.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Stable CLI fixtures with standard paths, renamed files and an unrelated malformed task each needed one scan for view, edit, archive and demote. View expanded just the requested body out of 10,000. Write commands check file change times, reread affected files under lock and refresh the scan after changes. Tests covered a duplicate introduced by an in-place replacement, relinking a changed dependent, a checkout switch during fetch and a local archive with newer text on another branch.

On an Apple M5, nine fresh CLI processes per command on the same 10,000 tracked synthetic tasks after a warm-up, alternating v2.0.3 and this branch with other branches and remotes off. Median task view BACK-5000 --plain went from 703.33 ms to 192.60 ms (3.65×). The default plain list went from 694.82 ms to 186.67 ms (3.72×). Both fall short of 5×. The CLI still reads every file to resolve identity and dependencies. No persistent copy is stored.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Single-task commands reuse one scan of task summaries. The CLI reports the actual archive destination and the ID that was demoted. A fresh read under the existing locks protects writes. Verified 88 CLI outcomes, 22 plain and JSON output pairs and 24 Git branch cases against v2.0.3. On 10 branches the CLI and web results and Git process counts matched. Type checks, lint, focused tests and interactive terminal checks passed.
<!-- SECTION:FINAL_SUMMARY:END -->
