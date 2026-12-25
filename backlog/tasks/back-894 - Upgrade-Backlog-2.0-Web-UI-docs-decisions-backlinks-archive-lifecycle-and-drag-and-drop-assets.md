---
id: BACK-894
title: >-
  Upgrade Backlog 2.0 Web UI docs, decisions, backlinks, archive lifecycle, and
  drag-and-drop assets
status: Done
assignee:
  - '@antigravity'
created_date: '2026-12-08T17:28:34Z'
updated_date: '2026-12-08T19:04:57Z'
labels: []
dependencies:
  - BACK-893
references:
  - src/server/record-routes.ts
  - src/server/project.ts
  - src/server/index.ts
  - src/web/components/MarkdownEditor.tsx
  - src/web/components/MermaidMarkdown.tsx
  - src/web/components/DocumentationIndex.tsx
  - src/web/components/DocumentationDetail.tsx
  - src/web/components/DecisionLog.tsx
  - src/web/components/DecisionReader.tsx
  - src/web/components/TaskDetails.tsx
modified_files:
  - src/server/record-routes.ts
  - src/server/record-responses.ts
  - src/server/project.ts
  - src/server/index.ts
  - src/web/lib/api.ts
  - src/web/utils/task-id-links.ts
  - src/web/contexts/TaskIdIndexContext.tsx
  - src/web/components/MermaidMarkdown.tsx
  - src/web/App.tsx
  - src/web/i18n/locales/en.ts
  - src/web/i18n/locales/de.ts
  - src/web/i18n/locales/es.ts
  - src/web/i18n/locales/fr.ts
  - src/web/i18n/locales/it.ts
  - src/web/i18n/locales/ja.ts
  - src/web/i18n/locales/ko.ts
  - src/web/i18n/locales/pt-BR.ts
  - src/web/i18n/locales/zh-CN.ts
  - src/web/components/MarkdownEditor.tsx
  - src/web/components/RecordPage.tsx
  - src/web/components/RecordReadActions.tsx
  - src/web/components/RecordArchive.tsx
  - src/web/components/DocumentationIndex.tsx
  - src/web/components/DocumentationDetail.tsx
  - src/web/components/DecisionLog.tsx
  - src/web/components/DecisionPageLayout.tsx
  - src/web/components/DecisionReader.tsx
  - src/web/components/DecisionDetail.tsx
  - src/web/components/WorkspaceRecords.tsx
  - src/web/components/TaskDetails.tsx
  - src/test/decision-supersession.test.ts
  - src/test/server-records-2-0.test.ts
  - src/test/web-records-2-0.test.tsx
priority: high
type: feature
ordinal: 474000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Web authors cannot drag or paste images into Markdown editors despite backlog/assets serving existing, archived docs and decisions vanish from the Web UI with no restore or delete controls, and Web pages recompute status transitions client-side without backlinks, supersession flows, or workspace scope filters.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Server routes delegate strictly to Core, exposing doc/decision detail view-models (capabilities, lineage, referencedBy), lifecycle endpoints (accept, reject, supersede, adopt, restore, delete, promote, demote), POST /api/assets, and GET /workspace/assets/*
- [x] #2 MarkdownEditor supports image drag-and-drop, clipboard paste, toolbar upload, Write/Split/Preview modes, and unsaved-changes protection across docs, decisions, and tasks, while MermaidMarkdown auto-links doc-N and decision-N references
- [x] #3 Web Documentation and Decision pages render Core capabilities (Accept, Reject, Supersede modal/flow, Adopt file, Restore, Delete, Promote/Demote), Active/Archived index filters, Referenced-by backlink panels, workspace project filters, and Task governing Decisions with supersession warnings without touching src/ui/*
- [x] #4 Focused server and Web DOM tests, typecheck, Biome check, codehygiene, and build pass
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Upgrade src/server/record-routes.ts, src/server/project.ts, and src/server/index.ts to delegate strictly to Core, exposing capabilities/lineage/referencedBy detail payloads, ?archived=true listing, restore/delete/adopt/accept/reject/supersede/promote/demote routes, POST /api/assets, GET /workspace/assets/* (with SVG CSP sandbox), and workspace aggregated record index.
2. Extend src/web/lib/api.ts and src/web/utils/task-id-links.ts + src/web/components/MermaidMarkdown.tsx with asset upload, lifecycle endpoints, static-export fallback parity, /workspace/assets/* URL transform, and auto-linking of doc-N and decision-N references.
3. Upgrade src/web/components/MarkdownEditor.tsx with drag-and-drop image upload, clipboard paste, toolbar upload, Write/Split/Preview modes, and unsaved-changes beforeunload protection.
4. Upgrade DocumentationIndex, DocumentationDetail, DecisionLog, DecisionDetail, DecisionReader, DecisionPageLayout, WorkspaceRecords, and TaskDetails (plus all 9 i18n locale files) with Core-driven capabilities, Supersede modal, Adopt file, Active/Archived filters, Restore/Delete, Promote/Demote, Referenced-by backlink panels, workspace project scope filters, and Task governing Decisions with supersession warnings.
5. Add focused server and serial Web DOM tests and verify check:types, Biome, codehygiene, and build.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Delegated all HTTP document, decision, and asset endpoints strictly to Core, exposing detail view-models (capabilities, lineage, referencedBy), lifecycle transitions (accept, reject, supersede, adopt, restore, delete, promote, demote), POST /api/assets, GET /workspace/assets/* (with SVG CSP sandbox), and workspace subtree record-index aggregation. Upgraded MarkdownEditor (image/PDF drag-and-drop, clipboard paste, toolbar upload, Write/Split/Preview modes, beforeunload guard), MermaidMarkdown (doc-N/decision-N auto-linking and standalone/workspace/project asset URL resolution), DocumentationIndex/Detail, DecisionLog/Detail/Reader/PageLayout, WorkspaceRecords, TaskDetails governing decisions + supersession warnings, and all 9 i18n locales without touching src/ui/* or src/mcp/*.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Delivered the Backlog 2.0 Web UI and HTTP server upgrade for Docs, Decisions, backlinks, archive lifecycle, workspace scope aggregation, task governing decisions, and drag-and-drop/clipboard assets, verified with check:types (0 errors across 647 files), Biome (479 files), codehygiene, build, and 218 passing tests.
<!-- SECTION:FINAL_SUMMARY:END -->
