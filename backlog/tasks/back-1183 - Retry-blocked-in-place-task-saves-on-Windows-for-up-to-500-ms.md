---
id: BACK-1183
title: Retry blocked in-place task saves on Windows for up to 500 ms
status: Done
assignee:
  - '@codex'
created_date: '2027-01-01T22:29:02Z'
updated_date: '2027-01-01T22:46:30Z'
field_updated_at:
  content: '2027-01-01T22:46:30.751Z'
  status: '2027-01-01T22:46:30.751Z'
labels: []
dependencies: []
references:
  - https://github.com/MrLesk/Backlog.md/issues/1478
  - file-storage
modified_files:
  - src/test/atomic-task-create.test.ts
  - src/file-system/replace-record.ts
  - src/utils/file-lock.ts
  - src/file-system/operations.ts
type: bug
ordinal: 714000
workflow_history:
  - at: '2027-01-01T22:29:04Z'
    author: '@codex'
    status: In Progress
  - at: '2027-01-01T22:40:33Z'
    checked: {ac: [3], dod: [1, 2, 3]}
  - at: '2027-01-01T22:46:30Z'
    author: '@codex'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 4]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
A Windows reader that briefly denies delete sharing can cause a task edit to fail even though the same edit succeeds once the reader closes. The user should not need to rerun the command or risk losing intervening work.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Only in-place task saves on Windows retry the same temporary file after rename returns EPERM or EACCES and the native fallback refuses replacement. A brief conflict clears without replaying the edit.
- [x] #2 Retries have a 500 ms cap including revalidation. A persistent conflict preserves the file and original error and cleans up the temporary file.
- [x] #3 Each retry verifies the original bytes and real path, checkout and on-disk lock ownership. Concurrent changes stop the save without removing a replacement lock or overwriting newer work.
- [x] #4 Tests exercise real Windows reader release and persistent refusal, plus concurrent changes, lock loss and the retry deadline.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Reproduce the failed publication in an isolated task save and exercise a real Windows handle in platform CI.
2. Keep the existing first attempt and opt in only from Windows in-place task saves. Use a single 500 ms deadline for retries, including checks before publishing.
3. Compare original bytes and resolved path, verify the original checkout without waiting on Git, and share lock ownership checks with the heartbeat.
4. Check failure cleanup, preserved edits and BOM handling, run project checks, review and open a PR for #1478.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
An isolated simulated Windows reader reproduced the immediate refusal before the fix. Checked transient EPERM and EACCES, fallback success and errors outside the retry policy. A persistent refusal used the same paths for all attempts and returned the original error after 482 ms. The clock test stops publication when validation reaches 500 ms.

The retry checks the original file bytes, link target, checkout and on-disk locks. A review reproduced loss of a replacement lock on the last refusal. The regression test now passes, and the temporary file is gone before a direct lock check reports failure.

Type checks, bun run check on the tracked tree and 158 focused tests passed on macOS. The Windows platform suite exercises a real reader without delete sharing.

The [Windows CI job](https://github.com/MrLesk/Backlog.md/actions/runs/53210909572/job/164779286009) passed the real CreateFileW reader test, covering refusal with the handle held and successful publication after it closed. The byte, checkout, lock and deadline tests passed there too. The only timeout in that job was the separate Git HTTPS proxy test, which passed locally.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
A brief Windows sharing conflict now allows the original in-place task edit to finish atomically within a 500 ms retry budget. A changed record, busy or switched checkout, or lost lock stops the retry. If replacement remains blocked, the original task and permission error are preserved. Creates, moves and other record stores keep their existing publication behavior.
<!-- SECTION:FINAL_SUMMARY:END -->
