---
id: BACK-902
title: >-
  Unify Task and Draft lifecycle, capabilities, draft restore/delete, and
  question view-models
status: Done
assignee:
  - '@antigravity'
created_date: '2026-12-08T21:44:44Z'
updated_date: '2026-12-08T22:11:12Z'
labels: []
dependencies:
  - BACK-900
references:
  - src/core/task-detail.ts
  - src/core/backlog.ts
  - src/server/project.ts
  - src/web/components/TaskDetails.tsx
  - src/web/components/DraftsList.tsx
  - src/web/components/QuestionDecision.tsx
modified_files:
  - src/core/task-lifecycle.ts
  - src/core/task-detail.ts
  - src/file-system/operations.ts
  - src/core/backlog.ts
  - src/core/superproject-queries.ts
  - src/commands/subproject-read.ts
  - src/cli.ts
  - src/guidelines/cli-instructions/records.md
  - src/server/project.ts
  - src/web/lib/api.ts
  - src/web/components/QuestionDecision.tsx
  - src/web/components/TaskQuestions.tsx
  - src/web/i18n/locales/en.ts
  - src/web/i18n/locales/de.ts
  - src/web/i18n/locales/es.ts
  - src/web/i18n/locales/fr.ts
  - src/web/i18n/locales/it.ts
  - src/web/i18n/locales/ja.ts
  - src/web/i18n/locales/ko.ts
  - src/web/i18n/locales/pt-BR.ts
  - src/web/i18n/locales/zh-CN.ts
  - src/web/components/TaskDetails.tsx
  - src/web/components/DraftsList.tsx
  - src/test/cli-task-state.test.ts
  - src/test/server-drafts-endpoint.test.ts
  - src/test/web-draft-editing.test.tsx
priority: high
type: feature
ordinal: 482000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
TaskDetail exposes no TaskCapabilities, forcing Web components to reconstruct read-only, draft, promote, demote, and archive rules locally; archived tasks lack restore/delete routes in HTTP and Web; archived drafts lack restore/delete in Core, CLI, HTTP, and Web; server/project.ts manually translates ~200 lines of task create/update DTO aliases; and QuestionDecision.tsx ignores server-verified question links to fire N+1 fetchDecision HTTP calls on mount.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Pure browser-safe src/core/task-lifecycle.ts defines TaskCapabilities and unified task create/update payload normalization shared by Core, Server, and Web
- [x] #2 Core, CLI (draft list --archived, draft restore, draft delete), HTTP server (task and draft restore/delete routes), and Web UI (TaskDetails and DraftsList) support full archive restore and delete lifecycle
- [x] #3 TaskDetail computes resolvedQuestions view-models so TaskQuestions and QuestionDecision render synchronously without N+1 fetchDecision waterfalls
- [x] #4 Focused unit, CLI, server, and Web DOM tests pass alongside check:types, Biome, codehygiene, and build
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Create pure browser-safe src/core/task-lifecycle.ts defining TaskCapabilities, resolveTaskCapabilities, normalizeTaskCreatePayload, and normalizeTaskUpdatePayload.
2. Enrich TaskDetail in src/core/task-detail.ts (and static ApiClient.fetchTask) with capabilities and resolvedQuestions view-models eliminating N+1 fetchDecision requests.
3. Add listArchivedDrafts, loadArchivedDraft, restoreDraft, and deleteDraft in FileSystem, Core, CLI (draft list --archived, draft restore, draft delete), and HTTP Server, alongside POST /api/tasks/:id/restore and POST /api/tasks/:id/delete.
4. Update TaskDetails.tsx, DraftsList.tsx, TaskQuestions.tsx, QuestionDecision.tsx, and all 9 locales to drive actions from TaskCapabilities, render Restore and Delete on archived tasks/drafts, and render resolvedQuestions synchronously.
5. Verify with focused unit, CLI, HTTP server, and Web DOM tests alongside check:types, Biome, and codehygiene.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Created browser-safe src/core/task-lifecycle.ts owning TaskCapabilities, resolveTaskQuestions, normalizeTaskCreatePayload, and normalizeTaskUpdatePayload; enriched TaskDetail with capabilities and resolvedQuestions; added listArchivedDrafts, loadArchivedDraft, restoreDraft, and deleteDraft across FileSystem, Core, CLI, and Server alongside POST /api/tasks/:id/restore and /delete; and wired TaskCapabilities, Restore, Delete, and Active | Archived draft tabs into TaskDetails.tsx, DraftsList.tsx, TaskQuestions.tsx, and QuestionDecision.tsx.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Unified Task and Draft lifecycle state into pure browser-safe src/core/task-lifecycle.ts, eliminated ~185 lines of manual HTTP payload mapping in server/project.ts, completed archive restore and permanent delete for Tasks and Drafts across Core, CLI, HTTP Server, and Web UI, and added pre-resolved question-to-decision view-models eliminating N+1 decision HTTP calls (verified with 61 passing tests across 7 suites).
<!-- SECTION:FINAL_SUMMARY:END -->
