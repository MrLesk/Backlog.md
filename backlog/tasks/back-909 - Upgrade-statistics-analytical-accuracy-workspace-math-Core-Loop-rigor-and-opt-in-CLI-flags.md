---
id: BACK-909
title: >-
  Upgrade statistics analytical accuracy, workspace math, Core Loop rigor, and
  opt-in CLI flags
status: Done
assignee:
  - '@antigravity'
created_date: '2026-12-09T20:51:11Z'
updated_date: '2026-12-09T21:30:10Z'
labels: []
dependencies:
  - BACK-908
references:
  - src/core/statistics.ts
  - src/formatters/statistics-plain-text.ts
  - src/formatters/json-output.ts
  - src/commands/statistics.ts
  - src/cli.ts
  - src/test/readiness-surface-agreement.test.ts
modified_files:
  - src/test/readiness-surface-agreement.test.ts
  - src/test/statistics.test.ts
  - src/test/cli-and-workspace-statistics.test.ts
priority: high
type: enhancement
ordinal: 489000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Independent audits of Statistics 2.0 identified inaccurate blocker and unblocker rankings, 2-segment folder false collisions, lifetime-average pace distorting forecasts, workspace rollup double-counting and percentile-of-percentile errors, and open-work checklist dilution. Fix all analytical defects in Core, add Core Loop finished-work audit and human question-to-answer response time metrics, separate Drafts from Waiting on you, and keep statistics --json full by default while adding opt-in --section, --max-count, and --skip flags.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Blockers share readiness.ts (removing hasLegacyBlocker, failing closed on contested IDs, and splitting blocked tasks into open work, unknown dependency, and abandoned dependency), unblockers rank by tasks made ready immediately then total downstream reach and gated milestone, and readiness-surface-agreement tests cover statistics
- [x] #2 File collisions match exact project-qualified modifiedFiles per task pair (plus predicted overlaps between ready task references and active modifiedFiles), >14d idle In Progress tasks report as Stale Claims, and Waiting on you separates unanswered questions and proposed decisions from Drafts to triage
- [x] #3 Forecasts and fixed-30d proportional workspace archetypes use a window-independent trailing 8-week throughput (median and range), sub-48h lead times report in hours, workspace rollups fix blocked-stage and errored-mount double counting plus pooled raw-age P50/P85 and live collisions, and Core computes Finished-Work Core Loop audit, Active-WIP checklists, and Question-to-Answer response time
- [x] #4 CLI backlog statistics --json outputs the full snapshot by default and narrows only when --section (summary|actions|flow|portfolio), --max-count, or --skip are passed, while --plain leads with actionable decisions and hides Drafts when zero
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Upgrade src/core/statistics.ts: remove hasLegacyBlocker and share readiness.ts + formatReadinessBlockers; fail closed on contested IDs; split blocked tasks into open work, unknown dependency, and abandoned dependency; rank unblockers by tasks made ready immediately then downstream reach and gated milestones; detect collisions on exact project-qualified modifiedFiles across non-stale active tasks plus predicted overlaps with ready task references; separate Drafts from Waiting on you and fix multi-question age pairing; add window-independent trailing 8-week throughput (median/range), fixed-30d proportional workspace archetypes with reasons, sub-48h lead times in hours, pooled raw-age workspace percentiles, blockedTodo/blockedInProgress stage separation, duplicate errored-mount guard, case-insensitive assignees/labels, distinct __unprioritized__ sentinel, Finished-Work Core Loop audit, Active-WIP checklists, and Question-to-Answer response time.
2. Update src/formatters/json-output.ts, src/formatters/statistics-plain-text.ts, src/commands/statistics.ts, and src/cli.ts: keep statistics --json full by default and support opt-in --section (summary|actions|flow|portfolio), --max-count, and --skip; make --plain action-first (NEXT, WAITING ON YOU, DRAFTS TO TRIAGE hidden when 0, STUCK & RISK, PERIOD FLOW & CORE LOOP).
3. Add statistics coverage to readiness-surface-agreement.test.ts and extend statistics.test.ts and cli-and-workspace-statistics.test.ts across all new analytical invariants and CLI flags.
<!-- SECTION:PLAN:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Upgraded statistics analytical accuracy in src/core/statistics.ts and CLI formatters: unified blocker readiness on readiness.ts with fail-closed contested IDs and 3-way blocker classification (open work, unknown ID, archived unfinished); ranked unblockers by immediate ready impact then downstream reach and gated milestones; replaced 2-segment folder collisions with exact project-qualified modifiedFiles pairs plus predicted overlaps against ready task references and separated >14d idle tasks into Stale Claims; separated Drafts to Triage from Waiting on Human and fixed multi-question oldest-age pairing; added window-independent trailing 8-week throughput (median/range), sub-48h lead-time hour formatting, fixed-30d proportional workspace archetypes with reasons, pooled raw-age percentiles, blocked-stage and duplicate errored-mount fixes, Active-WIP checklists, Finished-Work Core Loop audit, and Question-to-Answer response time; added opt-in --section, --max-count, and --skip flags while keeping backlog statistics --json full by default; verified across 52 tests in 7 suites.
<!-- SECTION:FINAL_SUMMARY:END -->
