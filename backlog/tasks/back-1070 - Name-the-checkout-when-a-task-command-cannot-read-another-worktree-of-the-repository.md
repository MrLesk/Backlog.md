---
id: BACK-1070
title: >-
  Name the checkout when a task command cannot read another worktree of the
  repository
status: To Do
assignee: []
created_date: '2026-12-16T02:00:48Z'
labels: []
dependencies: []
references:
  - src/git/record-reader.ts
  - src/core/record-ids.ts
  - src/core/backlog.ts
type: bug
ordinal: 649000
workflow_history:
  - at: '2026-12-16T02:00:51Z'
    status: To Do
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Task commands read every linked worktree of the repository to check IDs and assignments. When another Git command adds, removes or commits in one of those worktrees during the read, the command fails with a reason that points elsewhere: that the project root or active branch refs kept changing, Git's 134-line usage text for git diff --no-index, a shared Git lock that cannot be found, or "not a git repository" without the worktree's path. When the forced fetch for new IDs or assignments fails because another Git process holds a ref lock, the message blames the connection and hides Git's reason. Reproduced in a scratch repository: 16 of 30 task edits failed while worktrees were added and removed. Investigation notes: /private/tmp/claude-501/s/454321329937/scratchpad/silent-edit-exit/findings.md.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 When a task command cannot read another worktree of the repository, it names that worktree's path and says to run the command again when the other Git command has finished.
- [ ] #2 No Git usage text is printed, and the message no longer says that the project root kept changing when a worktree was added or removed.
- [ ] #3 When the fetch for new IDs or assignments fails, Git's own reason is printed with Backlog's message.
- [ ] #4 The command still fails and writes nothing, as before.
- [ ] #5 A test covers a linked worktree that cannot be read: exit code 1, the worktree's path is named, and no usage text appears.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 bun run check:types passes when TypeScript touched
- [ ] #2 bun run check . passes when formatting/linting touched
- [ ] #3 bun test (or scoped test) passes
<!-- DOD:END -->
