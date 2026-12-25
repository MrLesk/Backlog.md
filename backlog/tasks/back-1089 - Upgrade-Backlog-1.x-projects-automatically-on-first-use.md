---
id: BACK-1089
title: Upgrade Backlog 1.x projects automatically on first use
status: Done
assignee:
  - '@codex'
created_date: '2026-12-19T00:23:21Z'
updated_date: '2026-12-19T00:49:27Z'
field_updated_at:
  content: '2026-12-19T00:49:27.750Z'
  status: '2026-12-19T00:49:27.749Z'
labels: []
dependencies: []
references:
  - src/agent-instructions.ts
  - src/cli.ts
  - src/file-system/operations.ts
modified_files:
  - src/test/cli-upgrade-v1.test.ts
  - src/agent-instructions.ts
  - src/file-system/config-serialization.ts
  - src/core/upgrade-v1.ts
  - src/cli.ts
  - src/utils/find-backlog-root.ts
  - src/test/cli-init-create.test.ts
  - scripts/smoke-compiled-build.ts
  - scripts/run-ci-tests.ts
  - MIGRATING-TO-2.0.md
  - src/guidelines/human-instructions/overview.md
  - CLI-INSTRUCTIONS.md
  - src/test/workspace-list.test.ts
  - src/test/server-workspace.test.ts
  - src/file-system/operations.ts
  - src/core/backlog.ts
priority: high
type: enhancement
ordinal: 667000
workflow_history:
  - at: '2026-12-19T00:23:23Z'
    status: In Progress
  - at: '2026-12-19T00:49:27Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3, 4], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Backlog 1.x used projects for task categories and tags for documents. A direct 2.0 start can mistake categories for workspace paths, lose filters and allow a finished task in the old archive to be deleted without force.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 A missing, unversioned or 1.x managed block triggers the upgrade without a command or prompt. Restoring it safely repeats the check. Current blocks skip migration.
- [x] #2 Preserve genuine workspace paths and merge legacy task categories and document tags into labels across supported project layouts.
- [x] #3 Finished archived tasks move to completed using the configured final status. Preserve parked tasks, IDs, links and custom content, and never overwrite a conflicting record.
- [x] #4 Cover real 1.57.4 and Nix upgrades, repeat and concurrent startup, and explain the upgrade in the migration guide.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Inspect the old project on disk before workspace routing or instruction refresh.
2. Lock and validate changes to records, then update the instructions last.
3. Exercise both config layouts, conflicts, concurrency and the packaged Nix CLI. Update the guide and review.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Verified both config locations using the published 1.57.4 CLI and an MCP-only project. A copy of the 1.57.4 repository retained all 195 active task IDs and every byte in the active task directory. The one finished archived task moved to completed. Ten simultaneous creates on first use produced TASK-4 through TASK-13 with one instruction update. Reversing the marker ran the check again without changing converted data.

Verified a Linux ARM64 Nix profile upgrade, a pinned flake update, direct flake execution and a fresh install in a disposable environment. Tested the main build and an isolated 2.0 build with the pending Bun 1.5 changes. Confirmed recovery after a broken document or duplicate ID, unchanged second-run hashes, and force protection in an unopened workspace child. Checked both reviews, types, Biome, code hygiene, CLI and browser smoke checks.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Upgrade initialized 1.x projects automatically before routing ordinary commands. Convert legacy task categories and document tags to labels, preserve workspace paths and protect finished history across CLI and workspace browser access. Keep doctor available for repairs and update the instruction marker only after successful data changes. Verified 1,763 non-browser tests, 294 browser tests and 12 interactive terminal tests, plus packaged Nix and macOS upgrades. The migration guide covers recovery and script changes.
<!-- SECTION:FINAL_SUMMARY:END -->

## Questions & answers

<!-- SECTION:QUESTIONS:BEGIN -->
### Q1

Asked 2026-12-19T00:25:49Z by @codex

> What triggers the upgrade when a managed instruction block is old or missing?

Answered 2026-12-19T00:25:51Z by @codex

> Use the managed AGENTS.md instruction version. A missing block also means 1.x. Run automatically without confirmation or a manual command and repeat safely when the user restores the old instructions.
<!-- SECTION:QUESTIONS:END -->
