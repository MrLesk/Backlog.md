---
id: BACK-917
title: >-
  Fix CI and Nix packaging, repair board and draft-prefix regressions, and prune
  low-value unit tests
status: Done
assignee:
  - '@antigravity'
created_date: '2026-12-10T21:39:51Z'
updated_date: '2026-12-10T22:35:59Z'
labels: []
dependencies: []
references:
  - src/core/assets.ts
  - src/core/task-lifecycle.ts
  - src/ui/unified-view.ts
  - src/web/components/TaskDetails.tsx
  - src/web/components/DraftsList.tsx
  - src/server/project.ts
  - scripts/smoke-compiled-build.ts
  - scripts/run-ci-tests.ts
  - bun.nix
modified_files:
  - src/core/assets.ts
  - scripts/smoke-compiled-build.ts
  - src/ui/unified-view.ts
  - src/core/task-lifecycle.ts
  - src/core/task-detail.ts
  - src/server/project.ts
  - src/web/components/DraftsList.tsx
  - src/web/components/TaskDetails.tsx
  - src/test/tui-interactive-editor-handoff.test.ts
  - src/test/tui-app-shell.test.ts
  - src/test/config-watcher.test.ts
  - scripts/run-ci-tests.ts
  - src/test/test-utils.ts
  - scripts/update-nix.cjs
  - scripts/update-nix.test.cjs
  - flake.nix
  - bun.nix
priority: high
type: chore
ordinal: 497000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
CI and Nix package builds are failing on main due to a stale bun.nix lockfile, an undeclared transitive mdast type import in src/core/assets.ts under --linker=isolated, and an outdated --help banner assertion in scripts/smoke-compiled-build.ts. In addition, the full test suite masks two Backlog 2.0 regressions (piped backlog board hanging in blessed TUI instead of plain-text output, and active tasks in projects with task_prefix DRAFT losing Demote capability) alongside ~200 low-complexity (cccc <= 5) and redundant pre-2.0 micro-tests that slow down CI and freeze obsolete details.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 bun run check:types and bun run check pass under --linker=isolated without undeclared transitive imports
- [x] #2 Compiled binary passes scripts/smoke-compiled-build.ts and interactive TUI checks
- [x] #3 Piped non-TTY backlog board prints plain-text Kanban output instead of opening the interactive TUI shell, and active tasks in projects with task_prefix DRAFT retain Demote capability
- [x] #4 Test suite sheds cccc <= 5 non-regex unit tests and redundant or obsolete pre-2.0 micro-tests (~60-70% file reduction) while keeping scripts/run-ci-tests.ts platform contracts in sync and passing full CI parallel, DOM, and interactive PTY suites
- [x] #5 bun.nix matches bun.lock via scripts/update-nix.cjs and Nix builds (.#backlog-md, development-tools check, and nix develop trust preservation) succeed in Docker
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Derive Markdown AST node types from ReturnType<typeof fromMarkdown> in src/core/assets.ts and update the CLI help title check in scripts/smoke-compiled-build.ts.
2. Restore non-TTY plain-text board output in src/ui/unified-view.ts via renderBoardTui and remove the /^draft-\d+$/i prefix guess in src/core/task-lifecycle.ts in favor of explicit isDraft context across Server and Web.
3. Prune cccc <= 5 non-regex unit tests, decorative UI/help micro-tests, and redundant/obsolete pre-2.0 test files (~60-70% reduction), update scripts/run-ci-tests.ts PLATFORM_CONTRACT_FILES, and align kept tests with Backlog 2.0 behavior.
4. Regenerate bun.nix and verify nix build .#backlog-md, checks.development-tools, and nix develop trust preservation inside nixos/nix via Docker.
5. Verify isolated bun install, check:types, biome check, full CI parallel + DOM + interactive PTY test suites, compiled binary smoke checks, and codehygiene.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Verified under both macOS and Docker Linux (nixos/nix:latest):
- Regenerated bun.nix deterministically with pinned bun2nix 2.1.2, Node 26.13.1, and npm 12.2.3.
- Verified nix build .#backlog-md (including offline installCheckPhase smoke-compiled-build.ts), checks.aarch64-linux.development-tools, nix develop trust preservation, isolated --linker=isolated bun run check:types, and scripts/update-nix.test.cjs + scripts/ci-trust.test.cjs (7/7 pass).
- Reduced test files from 322 (92,176 lines) to 112 (65.2% reduction), removing cccc <= 5 non-regex unit tests, decorative UI/help micro-tests, and redundant pre-2.0 files.
- Verified CI platform profile (501/501 pass in 20.6s), full parallel + DOM profiles (1,724/1,724 pass in 89.4s), interactive PTY suite (11/11 pass), compiled binary smoke + PTY suite (6/6 pass), Biome check, and codehygiene.

Moved createUniqueTestDir in src/test/test-utils.ts under OS tmpdir() so uninitialized or post-cleanup test directories cannot resolve parent backlog paths into the live repository backlog/ directory.

Follow-up CI polish: canonicalized tmpdir() via realpathSync.native in src/test/test-utils.ts so macOS /private/var symlinks and Windows 8.3 short paths match git worktree realpaths, normalized trailing newline in scripts/update-nix.cjs and bun.nix so native pkgs.bun2nix matches npm bun2nix@2.1.2 output, and adopted bun2nix 2.1.2 packageJson helpers in flake.nix.

Fixed async view-mount race in src/test/tui-app-shell.test.ts where post-mount and post-tab-switch assertions read screen text synchronously before Overview, Milestones, Docs, Decisions, Drafts, and Settings finished async reload() on 2-vCPU Ubuntu CI.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Restored green CI and Nix package builds by deriving Markdown AST types from ReturnType<typeof fromMarkdown> in src/core/assets.ts (fixing --linker=isolated typechecking), updating the CLI --help banner check in scripts/smoke-compiled-build.ts, and regenerating bun.nix with pinned bun2nix 2.1.2. Fixed two Backlog 2.0 regressions uncovered by the full suite: restored non-TTY plain-text Kanban output in src/ui/unified-view.ts when backlog board is piped, and removed the /^draft-\d+$/i ID-prefix guess in src/core/task-lifecycle.ts in favor of explicit isDraft context across Server and Web so active tasks in projects with task_prefix DRAFT retain Demote capability. Pruned 209 low-complexity (cccc <= 5) and redundant pre-2.0 test files (322 -> 113 files, -64.9%), aligned scripts/run-ci-tests.ts and PTY/tmpdir test helpers, and verified Nix builds, isolated typecheck, Biome, codehygiene, compiled smoke tests, and all CI test profiles.
<!-- SECTION:FINAL_SUMMARY:END -->
