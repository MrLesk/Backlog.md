---
id: BACK-892
title: >-
  Build Backlog 2.0 Core doc and decision state machines, backlinks, task
  decisions, and asset store
status: Done
assignee:
  - '@antigravity'
created_date: '2026-12-08T17:28:31Z'
updated_date: '2026-12-08T17:55:23Z'
labels: []
dependencies:
  - BACK-891
references:
  - src/core/backlog.ts
  - src/types/index.ts
  - src/markdown/parser.ts
  - src/markdown/serializer.ts
  - src/file-system/operations.ts
modified_files:
  - src/types/index.ts
  - src/markdown/parser.ts
  - src/markdown/serializer.ts
  - src/core/assets.ts
  - src/core/record-lifecycle.ts
  - src/core/record-links.ts
  - src/core/task-detail.ts
  - src/file-system/operations.ts
  - src/core/backlog.ts
  - src/test/core-records-lifecycle.test.ts
priority: high
type: feature
ordinal: 472000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Docs and decisions validation and lifecycle transitions currently leak across HTTP routes, UI components, and CLI handlers, tasks cannot link governing decisions or surface supersession warnings, records lack computed backlinks, and Core has no asset write API for backlog/assets.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Core owns the decision state machine (acceptDecision, rejectDecision, supersedeDecision with cycle detection and atomic new-successor creation, status/superseded_by invariants, capabilities, and lineage)
- [x] #2 Core owns the document lifecycle (adoptDocument turning an ordinary docs Markdown file into a managed doc-N, unified Core input validation, and capabilities)
- [x] #3 Tasks support an optional decisions frontmatter list with stale/superseded governing decision diagnostics, and Core computes AST-aware dynamic backlinks (referencedBy) for docs and decisions without mutating target files
- [x] #4 Core.saveAsset stores sanitized original filenames under backlog/assets, deduplicates identical content, appends a short content hash only on collision, and respects autoCommit
- [x] #5 Focused Core tests, typecheck, Biome check, and codehygiene pass
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Extend src/types/index.ts, src/markdown/parser.ts, and src/markdown/serializer.ts with task decisions frontmatter list, DecisionCapabilities/DocumentCapabilities, DecisionLineage, RecordBacklinks, DocumentDetail/DecisionDetail, TaskDecisionNotice, and SavedAsset types.
2. Create src/core/record-lifecycle.ts implementing the Core decision state machine (acceptDecision, rejectDecision, supersedeDecision with cycle detection and atomic new-successor creation, capabilities) and document lifecycle (adoptDocument, unified Core input validation, capabilities).
3. Create src/core/record-links.ts implementing AST-aware dynamic prose and metadata backlink resolution (referencedBy for docs and decisions, lineage with supersedes and activeSuccessor, and stale/superseded task governing decision notices in task-detail.ts).
4. Create src/core/assets.ts implementing Core.saveAsset under backlog/assets with MIME/SVG/size safety, original sanitized filenames, SHA-256 deduplication, collision hash suffixing, and optional autoCommit, wired onto Core in src/core/backlog.ts.
5. Add focused Core tests covering decision state machine transitions and cycle refusal, document adoption and validation, task decisions and backlinks, and Core.saveAsset deduplication/collisions, and verify check:types, Biome, and codehygiene.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Implemented Core decision state machine (acceptDecision, rejectDecision, supersedeDecision with cycle detection and atomic successor creation, capabilities, and multi-hop lineage), document lifecycle (adoptDocument, unified Core input validation, capabilities), AST-aware dynamic prose/metadata backlinks (referencedBy), task decisions frontmatter with stale/superseded governing ADR diagnostics, and Core.saveAsset under backlog/assets with original sanitized filenames, SHA-256 deduplication, and hash-on-collision.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Delivered Core Backlog 2.0 document and decision state machines, dynamic backlinks, task governing decisions, and asset storage, verified with check:types, Biome, codehygiene, and 40 passing lifecycle tests.
<!-- SECTION:FINAL_SUMMARY:END -->
