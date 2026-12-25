---
id: BACK-893
title: >-
  Deliver Backlog 2.0 workspace doc and decision aggregation, doc promote and
  demote, and CLI parity
status: Done
assignee:
  - '@antigravity'
created_date: '2026-12-08T17:28:33Z'
updated_date: '2026-12-08T18:25:05Z'
labels: []
dependencies:
  - BACK-892
references:
  - src/core/superproject-queries.ts
  - src/core/workspace-records.ts
  - src/commands/subproject-read.ts
  - src/cli.ts
modified_files:
  - src/core/assets.ts
  - src/file-system/operations.ts
  - src/core/workspace-records.ts
  - src/core/superproject-queries.ts
  - src/formatters/json-output.ts
  - src/formatters/decision-plain-text.ts
  - src/formatters/task-plain-text.ts
  - src/commands/subproject-read.ts
  - src/types/task-edit-args.ts
  - src/utils/task-edit-builder.ts
  - src/cli.ts
  - src/completions/helper.ts
  - src/completions/helper.test.ts
  - CLI-INSTRUCTIONS.md
  - src/guidelines/cli-instructions/overview.md
  - src/guidelines/cli-instructions/task-execution.md
  - src/test/cli-decision-content.test.ts
  - src/test/cli-guidance.test.ts
  - src/test/cli-timestamps.test.ts
  - src/test/content-record-locks.test.ts
  - src/test/linked-record-commit.test.ts
  - src/test/cli-doc-restore-delete.test.ts
  - src/test/cli-doc-archive.test.ts
  - src/test/cli-create-preserves-existing-files.test.ts
  - src/test/cli-doctor.test.ts
  - src/test/content-frontmatter-preservation.test.ts
  - src/test/cli-doc-decision-board.test.ts
  - src/test/cli-doc-search.test.ts
  - src/test/cli-records-2-0.test.ts
  - src/utils/entity-id.ts
  - src/core/backlog.ts
  - src/core/record-lifecycle.ts
  - src/utils/task-links.ts
priority: high
type: feature
ordinal: 473000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
At a workspace root, task list and search aggregate across projects while doc list and decision list only show root records, documents lack promote/demote mobility across workspace scopes, and CLI lacks symmetric commands for the new Core doc and decision state machines.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Workspace doc list, doc search, decision list, and decision search aggregate across the workspace subtree with project, treePath, and projectName attribution, while single-ID view resolves unique IDs and fails closed listing matching projects when ambiguous
- [x] #2 Managed documents support atomic workspace promote and demote (moving exclusively referenced assets/... files with the document) alongside decision promote and demote
- [x] #3 CLI ships doc edit (replacing doc update), doc adopt, --json and --archived parity on doc and decision commands, decision accept/reject/supersede/search, task --decision/--add-decision/--remove-decision/--clear-decisions, and updated CLI instructions
- [x] #4 Focused CLI and workspace tests, typecheck, Biome check, and codehygiene pass
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Add atomic workspace document promote and demote (moving exclusively referenced assets/... files with crash-safe promotion_pending receipts) in src/file-system/operations.ts and src/core/workspace-records.ts.
2. Extend src/core/superproject-queries.ts and src/commands/subproject-read.ts with workspace subtree aggregation and single-ID view resolution for documents and decisions.
3. Enrich JSON and plain-text formatters in src/formatters/json-output.ts, src/formatters/decision-plain-text.ts, and src/formatters/task-plain-text.ts with capabilities, lineage, referencedBy, workspace scope fields, and task governing decision warnings.
4. Wire CLI parity in src/cli.ts, task edit builder/args, completions, and instructions (doc edit replacing doc update, doc adopt, doc promote/demote, --json/--archived parity, decision accept/reject/supersede/search, and task --decision/--add-decision/--remove-decision/--clear-decisions).
5. Add focused CLI and workspace tests and verify check:types, Biome, and codehygiene.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Delivered workspace subtree aggregation and unique/ambiguous single-ID view resolution for documents and decisions, atomic promoteWorkspaceDocument and demoteWorkspaceDocument moving exclusively referenced backlog/assets files, JSON and plain-text formatter enrichments, and CLI parity (doc edit replacing doc update, doc adopt, doc promote/demote, --json/--archived parity, decision accept/reject/supersede/search, and task --decision/--add-decision/--remove-decision/--clear-decisions).
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Delivered Backlog 2.0 workspace document and decision aggregation, atomic document promote/demote with exclusive asset transfer, and CLI parity without MCP, verified across 92 passing tests, typecheck, Biome, and codehygiene.
<!-- SECTION:FINAL_SUMMARY:END -->
