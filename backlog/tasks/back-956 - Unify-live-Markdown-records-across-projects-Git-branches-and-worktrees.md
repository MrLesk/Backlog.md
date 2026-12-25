---
id: BACK-956
title: Unify live Markdown records across projects, Git branches and worktrees
status: Done
assignee:
  - '@codex'
created_date: '2026-12-12T23:29:29Z'
updated_date: '2026-12-13T03:13:29Z'
labels: []
dependencies: []
references:
  - core
  - file-storage
  - git-operations
  - cross-branch-loading
  - src/core/superproject-queries.ts
modified_files:
  - scripts/benchmark-task-loading.ts
  - src/test/atomic-task-create.test.ts
  - src/file-system/operations.ts
  - src/core/backlog.ts
  - src/core/content-store.ts
  - src/types/proper-lockfile.d.ts
  - src/test/worktree-refresh.test.ts
  - src/git/operations.ts
  - src/test/filesystem.test.ts
  - src/git/record-reader.ts
  - src/types/index.ts
  - src/markdown/parser.ts
  - src/markdown/serializer.ts
  - src/core/task-fields.ts
  - src/core/task-loader.ts
  - src/core/task-identity-index.ts
  - src/test/task-field-history.test.ts
  - src/test/git.test.ts
  - src/test/shared-branch-task-loader.test.ts
  - src/core/init.ts
  - src/test/test-utils.ts
  - src/test/core.test.ts
  - src/test/content-store.test.ts
  - src/test/duplicate-task-repair.test.ts
  - src/test/task-identity-index.test.ts
  - src/test/server-tasks-spa-fallback.test.ts
  - src/core/record-ids.ts
  - src/git/refresh.ts
  - src/test/cli-task-view-edit.test.ts
  - src/cli.ts
  - src/core/task-lifecycle.ts
  - src/server/project.ts
  - src/web/lib/api.ts
  - src/web/components/TaskDetails.tsx
  - src/markdown/frontmatter.ts
  - src/ui/task-lifecycle.ts
  - src/ui/board.ts
  - src/ui/task-viewer-with-search.ts
  - src/test/core-records-lifecycle.test.ts
  - src/test/cli-records-2-0.test.ts
  - src/markdown/document-file.ts
  - src/utils/document-id.ts
  - src/test/decision-supersession.test.ts
  - src/file-system/config-serialization.ts
  - src/utils/config-watcher.ts
  - src/core/config-schema.ts
  - src/test/workspace-records.test.ts
  - src/test/server-workspace-records.test.ts
  - src/test/server-documents-endpoint.test.ts
  - src/test/cli-doc-archive.test.ts
  - src/test/cli-doc-restore-delete.test.ts
  - src/test/cli-decision-archive.test.ts
  - src/core/document-adoption.ts
  - src/test/cli-doc-decision-board.test.ts
  - src/utils/document-path.ts
  - src/test/cli-and-workspace-statistics.test.ts
  - src/core/task-detail.ts
  - src/commands/statistics.ts
  - src/core/statistics-loader.ts
  - src/ui/statistics-tui-model.ts
  - src/ui/superproject-tui.ts
  - src/ui/app-shell.ts
  - src/ui/views/milestones-view.ts
  - src/ui/components/task-questions.ts
  - src/ui/components/question-decision.ts
  - src/server/browser-export.ts
  - src/utils/task-path.ts
  - src/test/workspace-list.test.ts
  - src/core/workspace.ts
  - src/commands/task-flow.ts
  - src/ui/components/task-flow.ts
  - src/commands/workspace.ts
  - src/ui/superproject-session.ts
  - src/ui/superproject-overview-model.ts
  - src/core/superproject-queries.ts
  - src/core/content-reader.ts
  - src/core/workspace-records.ts
  - src/core/record-links.ts
  - src/formatters/json-output.ts
  - src/core/search-service.ts
  - src/test/docs-recursive.test.ts
  - src/test/server-search-endpoint.test.ts
  - src/test/cli-json-watch.test.ts
  - src/commands/watch-json.ts
  - src/test/watch-json.test.ts
  - src/commands/subproject-read.ts
  - src/test/tui-app-shell.test.ts
  - src/utils/task-watcher.ts
  - src/ui/unified-view.ts
  - src/test/task-watcher.test.ts
  - src/test/tui-task-composer.test.ts
  - src/test/cli-json-output.test.ts
  - src/test/cli-task-list.test.ts
  - src/test/filesystem-task-cache.test.ts
  - src/core/record-lifecycle.ts
  - src/ui/views/docs-view.ts
  - src/ui/views/decisions-view.ts
  - src/server/index.ts
  - src/web/contexts/WorkspaceContext.tsx
  - src/test/web-workspace-overview.test.tsx
  - src/test/server-workspace.test.ts
  - src/core/workspace-watch.ts
  - src/ui/views/overview-view.ts
  - src/test/auto-commit.test.ts
  - src/file-system/stable-read.ts
  - src/utils/task-builders.ts
  - src/git/branch-watch.ts
  - src/core/record-history.ts
  - src/test/cli-task-state.test.ts
  - src/test/dependency.test.ts
  - src/constants/index.ts
  - src/commands/advanced-config-wizard.ts
  - src/ui/views/settings-view.ts
  - src/web/components/InitializationAdvancedSettings.tsx
  - src/utils/task-record-index.ts
  - src/utils/readiness.ts
  - src/utils/dependency-graph.ts
  - README.md
  - CLI-INSTRUCTIONS.md
  - src/guidelines/cli-instructions/task-execution.md
  - src/guidelines/cli-instructions/records.md
  - src/guidelines/human-instructions/authoring.md
  - src/test/cli-task-delete.test.ts
  - src/core/statistics.ts
  - src/web/lib/browser-snapshot.ts
  - src/test/tui-interactive-editor-handoff.test.ts
  - src/utils/editor.ts
  - src/test/web-task-details-unsaved-navigation.test.tsx
  - scripts/smoke-parallel-task-locking.sh
  - src/file-system/replace-record.ts
priority: high
type: feature
ordinal: 536000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
People and agents need the same task information in a project and its workspace while they edit different branches or use several CLI processes. A completed copy can hide a deliberate reopen, an unrelated edit can mask status, and a document number can be reused when the filename is arbitrary. The reviewed December design supersedes the older local CLI split, status ranking and proposed custom coordination ref. Keep Markdown authoritative and writes scoped to the selected checkout.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 CLI, terminal and browser queries share project and workspace visibility across eligible local and remote branches and live linked checkouts. Preserve project identity, archives, local mutation targets and fail closed on ambiguity.
- [x] #2 Resolve actual changes to task fields independently. A later label preserves In Progress, an explicit reopen wins and linked records resolve from the selected source.
- [x] #3 Use batched Git reads, bounded configurable remote work and incremental discovery including untracked files, branch switches and workspace membership changes. Filesystem-only and remote-disabled projects stay offline.
- [x] #4 Concurrent CLI reads and writes preserve successful edits and complete records. Prevent ID reuse across local worktrees, dependency cycles and silent reassignment. Allow deliberate takeover after checking the observed holder.
- [x] #5 Documents and decisions use frontmatter identity with arbitrary filenames. Automatically adopt eligible documents in writable sessions, preserve links and metadata and offer review before updating existing collections.
- [x] #6 Document shipped behavior and verify isolated stress cases, including 10000 tasks and 500 branches, concurrent processes, offline reads and cache-independent results.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Pin observed failures in isolated fixtures and measure baseline behavior.
2. Implement safe file publication, identity, live checkout reads and shared query scope.
3. Batch Git changes, resolve per-field times and enforce short shared assignment and allocation locks.
4. Adopt ordinary documents in place and make workspace, CLI, terminal and browser use the shared rules.
5. Update help, run scale, concurrency, interactive and CI checks, perform independent reviews, then commit and push the verified changes to main as requested.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Reproduced data loss during a stale board move, dependency and assignment races and visibility problems in isolated Git repositories. Added shared worktree locks, atomic file publication, batched Git reads, field history and assignment confirmation. The first 240-task sample dropped from 364 to 13 Git processes. Final scale and verification still pending.

Verified tracked versus unrelated README adoption in two linked worktrees and preserved spaces in stored paths. CLI, terminal, browser and workspace queries now use the same task rows. Reproduced an unqualified workspace lookup silently choosing the wrong project, then verified it fails closed for both duplicate and unreadable projects. Focused workspace run passed 38 tests.

Verified startup discovery while the first scan is in flight, idle CLI watches, live terminal changes, workspace membership refresh and a browser overview socket receiving an untracked sibling task. The first exported suite exposed a filename collision and stale test fixtures. Fixed the collision and verified preservation of the previous file.

Verified the built CLI on 10,000 tasks plus 500 different branch changes, one local edit and three checkouts. All statuses matched, including after cache removal. Twelve parallel edits originally left six commits missing. With checkout-scoped Git index locking all twelve committed separately and the unrelated staged file stayed staged. Reproduced and fixed an untracked sibling rename failure and a dependency cycle spanning worktrees. Verified 24 simultaneous creates, one assignment winner, stale takeover refusal, 36 competing edits and 60 full reads during 32 renames.

Verified remote-enabled reads, cooldown, pruning, offline fallback, safe allocation refusal with missing Git objects, and zero Git traffic in filesystem-only mode. A real watch saw a second push after the one-minute refresh. Covered same-ID document and decision conflicts and linked worktree history in a focused 260-test pass.

Verified 32 projects in eight repositories and 16 checkouts with 1,696 expected results. Added checks for archive and draft moves, dependency and decision cycles, changes while document IDs are assigned, and legacy Git history with no branch age limit. Verified compiled help and both instruction guides in a disposable project. Terminal tests caught a quit key interrupting a pending editor save. Kept the terminal suspended until publication.

Verified complete reads while stopping a checkout mid-switch, 84 reads during 36 branch switches in each visibility mode, and 16 concurrent Git commits with unrelated staged data preserved. Verified equal-time field updates, reversions, criss-cross merges and unrelated histories. The independent simplicity review identified inherited duplicate files and inconsistent dependency readiness. Added failing examples and fixed both. All four 1,000 or 10,000 task and 10 or 500 branch fixtures passed, including edits and three worktrees.

Reproduced and fixed a published dependency graph using the wrong branch and an open view showing half a checkout. A paused Git switch now shows complete sets of 24 tasks. Exported links match the task source, with excluded document and decision content absent. Removed the terminal selection's redundant second Git read after reproducing a close-time error with a delayed worktree list. Verified two timed fetches with a new remote task visible at 62 seconds. Updated the document example to the generated filename.

Verified 4,352 field values across 17 branches after 2,160 edits in 240 commits. Under 10,000 tasks, 500 branches and three live checkouts, two of twelve creates originally reached the lock limit. Cached committed ID and board position data and verified changed paths under the lock. All 18 combined operations now complete in 17.2 seconds with the same limit. Confirmed one set of IDs for 12 shared documents and three distinct IDs for independent names across six concurrent CLI processes. Verified linked directories and symlink targets on separate branches.

Verified the full isolated runner with 1,578 passing non-DOM tests, 12 skipped and 242 passing DOM tests. A late filesystem rename notification no longer causes redundant statistics reads (32 runs checked). Reproduced a terminal quit during a delayed save by holding Git's index lock past the quit keys. Buffer terminal input after the external editor exits, then restore the screen once the edit is saved. The five interactive editor tests now cover the delayed save and verify that both rapid edits are present on disk.

A real Git revert restoring old frontmatter stamps was incorrectly dated by the old value. Verified the fix from both branches for task status and document content. All 108 focused tests and all 17 bundled/compiled terminal cases passed. The full stress rerun passed, including 84 reads during rapid switches, 4,352 independently calculated field results, 16 simultaneous Git auto-commits, 24 creates and 1,696 unique workspace tasks. Measured 1.03 s cold for 10,000 tasks and 500 branches, 1.40 s across three checkouts, identical after cache removal. Confirmed the browser keeps the prior assignee on cancellation. Simplified the now task-only rename handling and verified 181 tests covering the reader and watcher.

The full-context review reproduced three issues. Distinct tracked files adopted with the same ID now remain ambiguous. A shared file revision connects a squash merge to later edits. Board and terminal saves return the resolved row without copying other checkouts' fields into the file. Verified all three with regression tests and 227 focused passes. A second fixture found that adding a label gave an earlier manual status the wrong time. Capture the earlier edit against HEAD before saving, including when a competing edit arrives later. Confirmed both scenarios. Updated the parallel locking script to use current init options and checked create, promote, demote and contended edit with 12 clients on Bun 1.4.4.

GitHub CI on 64d64ae3 passed Linux, macOS, all six builds and Nix. Windows failed three checks. An open task blocked replacement, a checkout with Windows line endings hid a newer title, and the five parallel commits took longer than the test limit. Reproduced the title failure with Git core.autocrlf enabled.

Reproduced all three stale content selections using Windows line endings. History now compares the text while save checks keep using the exact bytes. On Windows, an open destination can be replaced using FileRenameInfoEx with POSIX rename semantics. Verified the memory layout and Unicode paths in a local test library. The Windows runner will exercise the actual system call.

Traced the five-writer timeout with 50 ms added to every Git process. Batched staging and index checks reduced 344 launches to 184. The original 10-second limit, five concurrent writers, staged-file protection and rollback assertions all passed. Verified disabled, folder and configured Git hooks. Another 16-process stress run across two linked checkouts with SHA-256 Git objects and Windows line endings first refused three independent edits during a burst of commits. Now changes to the same checked-out branches share the existing checkout stability check. All 16 commits succeeded, both checkouts returned the same task fields, both protected staged files survived, and every configured post-commit hook ran. A separate 16-commit run in one checkout passed too.

CI on f844c594 passed all three previously failing Windows checks, including the actual open-file replacement and all five concurrent Git commits in 6.85 seconds. The new status burst regression took longer than ten seconds on Windows. The local Git trace showed 282 Git launches because its second writer invoked a full cross-branch read and auto-commit inside every read of the first writer.

The status burst fixture now saves the other checkout through Backlog and commits the file with Git, so it avoids recursively scanning every branch while the first checkout is reading. It still makes five separate status changes and now also verifies the five Git commits. The revised test failed on 64d64ae3 with the original unstable snapshot error. On the fix, Git launches fell from 282 to 109 and the test took 6.98 seconds with Windows line endings and 50 ms added to every Git process. All 532 local platform checks passed. The application code is unchanged from f844c594.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
The CLI, terminal and browser now share a project view of Markdown files across Git branches and linked checkouts. Changes to status, labels and assignment are timed separately. Related content uses the selected source. Shared local locks, checked saves and explicit takeover protect parallel work. Documents and decisions use frontmatter IDs and keep their filenames.

Type checks, Biome, compiled CLI checks and both reviews passed after fixes. The full CI runner passed 1,828 tests. All 12 interactive cases skipped there passed separately, with six also checked against the compiled binary. Stress checks passed across 10,000 tasks, 500 branches and three worktrees, including cache removal and 18 overlapping commands. The 32-project workspace returned all 1,696 records. Verified 4,352 field values, 84 reads during rapid switches, 24 concurrent creates, 16 concurrent commits and one winner among 12 claim attempts. The follow-up also verified Windows line endings, slow Git commands and 16 concurrent commits split across two worktrees. Tested disabled, offline and incomplete remotes and competing document adoptions.

Separate clones see changes after a push and fetch. Existing branch age settings are respected. Review existing documents once with `backlog doc adopt --all` before enabling automatic ID assignment. See the branch visibility and concurrent edits section in CLI-INSTRUCTIONS.md.
<!-- SECTION:FINAL_SUMMARY:END -->

## Questions & answers

<!-- SECTION:QUESTIONS:BEGIN -->
### Q1

Asked 2026-12-13T02:37:33Z by @codex

> A feature branch starts a task at 10:00. At 10:05 main adds a label while its copy still says To Do. What should the shared view show?

Answered 2026-12-13T02:37:34Z by @codex

> Show In Progress and the new label. The latest actual status change wins, including an explicit move back to an earlier status.
<!-- SECTION:QUESTIONS:END -->
