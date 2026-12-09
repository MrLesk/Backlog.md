---
id: BACK-904
title: Unify document classification on labels and remove hardcoded document types
status: Done
assignee:
  - '@antigravity'
created_date: '2026-12-08T22:14:10Z'
updated_date: '2026-12-08T22:46:48Z'
labels: []
dependencies: []
modified_files:
  - src/types/index.ts
  - src/markdown/document-file.ts
  - src/markdown/parser.ts
  - src/markdown/serializer.ts
  - src/utils/label-filter.ts
  - src/core/record-lifecycle.ts
  - src/core/backlog.ts
  - src/core/record-links.ts
  - src/core/search-service.ts
  - src/core/superproject-queries.ts
  - src/core/statistics.ts
  - src/formatters/json-output.ts
  - src/cli.ts
  - src/commands/subproject-read.ts
  - src/completions/data-providers.ts
  - src/completions/helper.ts
  - src/server/record-routes.ts
  - src/guidelines/cli-instructions/records.md
  - CLI-INSTRUCTIONS.md
  - src/web/components/DocumentationIndex.tsx
  - src/web/components/DocumentationDetail.tsx
  - src/web/App.tsx
  - src/web/components/WorkspaceRecords.tsx
  - src/web/components/StatisticsSections.tsx
  - src/web/i18n/locales/en.ts
  - src/web/i18n/locales/de.ts
  - src/web/i18n/locales/es.ts
  - src/web/i18n/locales/fr.ts
  - src/web/i18n/locales/it.ts
  - src/web/i18n/locales/ja.ts
  - src/web/i18n/locales/ko.ts
  - src/web/i18n/locales/pt-BR.ts
  - src/web/i18n/locales/zh-CN.ts
  - src/test/web-documentation-index.test.tsx
  - src/test/web-document-properties.test.tsx
  - src/test/web-records-2-0.test.tsx
  - src/test/web-record-archive.test.tsx
  - src/test/web-search-dialog.test.tsx
  - src/test/web-side-navigation-loading.test.tsx
  - src/test/server-documents-endpoint.test.ts
  - src/test/server-search-endpoint.test.ts
  - src/test/cli-doc-decision-board.test.ts
  - src/test/cli-doc-search.test.ts
  - src/test/cli-doc-view.test.ts
  - src/test/cli-records-2-0.test.ts
  - src/test/cli-doctor.test.ts
  - src/test/cli-incrementing-ids.test.ts
  - src/test/cli-json-output.test.ts
  - src/test/cli-list-window.test.ts
  - src/test/cli-search-command.test.ts
  - src/test/content-frontmatter-preservation.test.ts
  - src/test/content-identity.test.ts
  - src/test/content-record-locks.test.ts
  - src/test/core-records-lifecycle.test.ts
  - src/test/content-store.test.ts
  - src/test/core.test.ts
  - src/test/docs-recursive.test.ts
  - src/test/filesystem.test.ts
  - src/test/markdown.test.ts
  - src/test/search-service.test.ts
  - src/test/statistics.test.ts
  - src/test/server-records-2-0.test.ts
priority: high
type: feature
ordinal: 484000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Documents currently use two separate non-standard classification fields: a hardcoded 4-value document type enum (readme, guide, specification, other) rendered as top-level Web filter tabs and a separate tags array, while Tasks use project-standard labels. Unify document classification on labels across Markdown frontmatter, Core lifecycle and search, statistics records breakdown, CLI flags, HTTP API, Web UI index and detail views, and i18n locales, removing hardcoded document types and tags completely.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Document types, parser, serializer, and Core lifecycle replace document type and tags with labels, omitting empty labels in frontmatter and rejecting invalid label payloads
- [x] #2 CLI doc commands (create, edit, adopt, list, search) and workspace doc aggregation replace -t/--type and --tags with Task-consistent label flags (-l/--labels, --label, --add-label, --remove-label, --clear-labels) and case-insensitive label filtering
- [x] #3 HTTP document routes, JSON output, search indexing, and statistics records breakdown expose document labels instead of hardcoded document types and tags
- [x] #4 Web UI Docs index removes the hardcoded Readmes/Guides/Specifications/Other filter tabs and Type column, renders LabelFilterDropdown only when document or configured labels exist, and Docs detail edits Labels via ChipInput across all 9 locales
- [x] #5 Typecheck, Biome lint, codehygiene, build, and focused unit, CLI, server, and Web UI tests pass
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Replace DOCUMENT_TYPE_VALUES, DocumentType, Document.type, and Document.tags with labels across src/types/index.ts, src/markdown/document-file.ts, src/markdown/parser.ts, and src/markdown/serializer.ts.
2. Update src/core/record-lifecycle.ts, src/core/backlog.ts, src/core/record-links.ts, src/core/search-service.ts, src/core/superproject-queries.ts, src/core/statistics.ts, src/utils/label-filter.ts, and src/formatters/json-output.ts to validate, mutate (replace, add, remove, clear), search, summarize, and serialize document labels.
3. Replace -t/--type and --tags on backlog doc create/edit/adopt/list/search (and workspace subproject-read) with -l/--labels, --label, --add-label, --remove-label, and --clear-labels in src/cli.ts, src/commands/subproject-read.ts, src/completions/, src/guidelines/cli-instructions/records.md, and CLI-INSTRUCTIONS.md.
4. Update /api/docs routes in src/server/record-routes.ts and client types in src/web/lib/api.ts to accept and return labels.
5. Update src/web/components/DocumentationIndex.tsx, DocumentationDetail.tsx, StatisticsSections.tsx, App.tsx, WorkspaceRecords.tsx, and all 9 src/web/i18n/locales/*.ts files to remove hardcoded document type tabs/columns/keys, use Labels ChipInput, and show LabelFilterDropdown when document or configured labels exist.
6. Test plan:
   - Frontmatter & lifecycle (AC 1): extend markdown.test.ts, content-frontmatter-preservation.test.ts, and core-records-lifecycle.test.ts to catch serialized type/tags, non-omitted empty labels, or unvalidated label arrays.
   - CLI label mutations & filtering (AC 2): extend cli-doc-decision-board.test.ts and cli-records-2-0.test.ts to catch broken --add-label/--remove-label/--clear-labels mutations or case-insensitive --labels list filtering.
   - Server & Web UI (AC 3-4): extend server-documents-endpoint.test.ts and web-document-properties.test.tsx to catch obsolete type tabs, visible label dropdown when zero labels exist, or broken ?label= filtering on DocumentationIndex.
<!-- SECTION:PLAN:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Unified document classification on standard labels and removed the hardcoded 4-value document type enum and separate document tags across all surfaces:
- Markdown, types, and Core lifecycle: removed DOCUMENT_TYPE_VALUES, DocumentType, Document.type, and Document.tags; parseDocument and serializeDocument read and write labels (omitting empty labels in frontmatter while preserving unknown YAML metadata); Core document create, adopt, and update validate labels and support atomic incremental addLabels/removeLabels mutations under content record locks.
- Search, statistics, and JSON output: SearchIndex indexes document labels and supports label filters; workspace document queries filter case-insensitively by --labels; StatisticsSnapshot records.documents replaces byType with byLabel; JSON document summaries publish labels: string[].
- CLI, completions, and HTTP server: backlog doc create/adopt/list accept -l/--labels, backlog doc edit accepts -l/--label, --add-label, --remove-label, and --clear-labels with mutual-exclusion checks matching task edit, shell completions suggest configured/task/document labels, and /api/docs routes accept and return labels.
- Web UI and i18n: DocumentationIndex removes the Readmes/Guides/Specifications/Other filter tabs and Type column, rendering LabelFilterDropdown (?label=...) only when document labels or active URL label filters exist; DocumentationDetail removes the Type selector and edits Labels via ChipInput (with project label suggestions) during creation and viewing; removed obsolete documentType/type* and common.tags keys across all 9 locales.
- Verification: bun run check:types (0 errors across 673 files), bun run check (0 errors across 494 files), codehygiene (0 findings on changed lines), bun run build, and 33 unit, CLI, server, and Web UI DOM test suites all passed.
<!-- SECTION:FINAL_SUMMARY:END -->
