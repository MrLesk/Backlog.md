---
id: BACK-1116
title: Keep one record when a squash merge or an amended commit also edits it
status: Done
assignee:
  - '@claude'
created_date: '2026-12-24T16:07:05Z'
updated_date: '2026-12-24T16:16:17Z'
field_updated_at:
  status: '2026-12-24T16:14:15.410Z'
  content: '2026-12-24T16:16:17.100Z'
labels: []
dependencies: []
references:
  - https://github.com/MrLesk/Backlog.md/issues/1372
  - src/core/task-identity-index.ts
  - src/core/content-reader.ts
  - src/core/task-fields.ts
modified_files:
  - CLI-INSTRUCTIONS.md
  - src/core/content-reader.ts
  - src/core/task-fields.ts
  - src/core/task-identity-index.ts
  - src/utils/utc-timestamp.ts
  - src/test/shared-branch-task-loader.test.ts
  - src/test/task-field-history.test.ts
priority: high
type: bug
ordinal: 686000
workflow_history:
  - at: '2026-12-24T16:07:07Z'
    status: In Progress
  - at: '2026-12-24T16:14:15Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3, 4, 5, 6], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Teams that squash-merge often update the task in the same commit, for example to set it to Done. Since 2.0.0, Backlog then counts two tasks with the same ID until the feature branch is deleted, also when only the remote branch is left. Viewing and editing the ID is refused, and tasks that depend on it leave the ready list. Amending the commit that created a task after a push has the same effect. Documents and decisions are affected too. Reported in GitHub issue 1372.

BACK-956 links two branch copies only when they share one exact file version, so that separate tasks with the same ID are never mixed. A commit that merges and edits at once leaves no shared version. BACK-813 already treats the same ID and the same creation second as one task for renamed files.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 A task, document or decision created on a branch stays one record when the squash commit also edits it. It can be viewed on both branches and edited on the branch with its current text
- [x] #2 The same holds when the squash commit changes the title or archives a finished task, and when the creating commit is amended after a push
- [x] #3 A task that depends on the squashed task appears in the ready list once that task is Done on the current branch
- [x] #4 Separately created records with the same ID stay ambiguous when their creation times differ, have no time of day or cannot be read
- [x] #5 Two files that claim one ID in the same checkout or branch stay ambiguous, even with the same creation time
- [x] #6 A value changed by hand in the squash commit is shown instead of the older branch value, before and after the commit
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Add regression tests for a squash commit that also edits a task, document and decision, by command and by hand. Give the fixtures for separate and copied records real creation times.
2. Share one creation time helper. Treat branch copies as one record when every copy has the same ID and creation second. Without a readable time on every copy, keep the current rule: they must share a file version.
3. When two copies state the same edit time, show the one written later (commit or file time). Prefer the editable local copy when its value is the same.
4. Describe the rule in CLI-INSTRUCTIONS.md and run the reported steps with a compiled build in a scratch project.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Before the fix both new history tests failed: one for a squash commit edited with commands, one for a squash commit edited by hand. The fixtures for separate and copied records now have real creation times, so they guard the new rule too.

Linking copies by creation time alone was not enough. When someone edits a file by hand in the squash commit, the old timestamp stays in it. Both copies then state the same time, and the file hash decided which value was shown. In a trial 5 of 10 runs showed the old status. Equal times are now settled by the later commit or file time, for tasks, documents and decisions.

That tie-break alone would have refused text edits on a copy that is identical on another branch. The editable local copy is therefore preferred when it has the same value and time. This also removes a wrong refusal that existed before: after a clean squash in the same second, a text edit on the feature branch was refused although both files were identical.

Remaining limit: two separate clones can create the same ID in the same second. Backlog then shows one record until the branches meet. Merging them gives a Git conflict or the duplicate ID error, and both files stay on disk.

Checked with a compiled build in scratch projects: squash with edit, title change, finish and archive, amend after a push with only the remote branch left, documents, decisions, dependents in the ready list, hand edits (18 runs), separate creations one second apart, date without a time, and a copied document in one branch.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Copies of a task, document or decision on different branches now count as one record when they have the same ID and the same creation second, also when a squash merge or an amended commit edited the file. Without a readable creation time on every copy, the earlier rule still applies: they must share a file version. Two files with one ID in the same checkout stay ambiguous.

When two copies state the same edit time, the one written later is shown. A copy that is identical on another branch stays editable in the current checkout.

Verified with new regression tests, type check, Biome and a compiled build in scratch projects. The full suite passed on a busy machine except for one timing test per run: the start of an editor script (`server-project-files.test.ts`, also fails at random on the unchanged source) and the kill of a stuck fetch (`git.test.ts`, passes alone 8 of 8 times).
<!-- SECTION:FINAL_SUMMARY:END -->
