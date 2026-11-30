---
id: BACK-845
title: Read and edit Markdown documents by their path
status: Done
assignee:
  - '@codex'
created_date: '2026-11-30T00:49:00Z'
updated_date: '2026-11-30T01:16:00Z'
labels:
  - core
  - web
dependencies:
  - BACK-832
references:
  - src/file-system/operations.ts
  - src/core/backlog.ts
  - src/core/content-store.ts
  - src/utils/document-id.ts
  - src/cli.ts
  - src/mcp/tools/documents/handlers.ts
modified_files:
  - CLI-INSTRUCTIONS.md
  - src/cli.ts
  - src/completions/data-providers.ts
  - src/completions/helper.test.ts
  - src/completions/helper.ts
  - src/core/backlog.ts
  - src/core/content-store.ts
  - src/core/search-service.ts
  - src/file-system/operations.ts
  - src/formatters/json-output.ts
  - src/guidelines/agent-guidelines.md
  - src/guidelines/cli-instructions/task-execution.md
  - src/guidelines/mcp/overview-tools.md
  - src/guidelines/mcp/overview.md
  - src/markdown/document-file.ts
  - src/markdown/parser.ts
  - src/mcp/README.md
  - src/mcp/tools/documents/handlers.ts
  - src/mcp/tools/documents/index.ts
  - src/mcp/tools/documents/schemas.ts
  - src/mcp/utils/document-response.ts
  - src/mcp/validation/validators.ts
  - src/server/browser-export.ts
  - src/server/index.ts
  - src/test/cli-doc-decision-board.test.ts
  - src/test/cli-doc-search.test.ts
  - src/test/cli-doc-view.test.ts
  - src/test/content-identity.test.ts
  - src/test/content-store.test.ts
  - src/test/docs-recursive.test.ts
  - src/test/document-archive.test.ts
  - src/test/markdown.test.ts
  - src/test/mcp-documents.test.ts
  - src/test/server-documents-endpoint.test.ts
  - src/test/web-document-properties.test.tsx
  - src/test/web-documentation-index.test.tsx
  - src/types/index.ts
  - src/types/neo-neo-bblessed.d.ts
  - src/utils/document-id.ts
  - src/utils/list-window.ts
  - src/web/App.tsx
  - src/web/components/DocumentationDetail.tsx
  - src/web/components/DocumentationIndex.tsx
  - src/web/components/SideNavigation.tsx
  - src/web/lib/api.ts
  - src/web/utils/reconcile.ts
  - src/web/utils/urlHelpers.ts
type: feature
ordinal: 438000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
People keep ordinary Markdown files in the configured Backlog docs folder. They need to find and edit those files alongside managed documents without renaming them, assigning an ID, or replacing other front matter.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 List, search and open ordinary Markdown files recursively, including README files, by exact docs-relative path. Managed ID lookups and duplicate ID errors keep their meaning.
- [x] #2 The CLI, interactive document list/view, MCP and live browser use the same project-scoped document identity. Equal filenames in different folders remain distinct.
- [x] #3 For a path-owned document, title and body are editable; a title edit updates only the title field, a body edit preserves unrelated front matter, and neither changes the filename or allocates an ID.
- [x] #4 Published Docs include the chosen Markdown files as read-only data when Docs are selected; an export without Docs does not publish them and no static view calls a live API.
- [x] #5 Shipped help and agent instructions explain how to address files; verification covers nested duplicate names, title-only and body-only saves and real browser interactions.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Read existing managed documents by ID and ordinary Markdown by the exact path relative to the configured docs directory. Preserve all front matter other than an explicitly changed title and preserve untouched body bytes. Use the existing interactive document chooser and reader, CLI and MCP view/update commands, and the shared store for search and live updates. Stack the separate file reader route and published snapshots on the Docs redesign. Check equal names in nested directories, real title/body updates, live refresh, read-only exports, and all existing managed lifecycle rules.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Managed document IDs keep their existing meaning, including IDs that end in .md. A leading ./ selects an ordinary file even if the same text is also a managed ID. File updates retain the filename, unedited Markdown and other YAML entries. A title edit refuses a change that would alter another field through a YAML alias.

Verified the compiled CLI, four interactive terminal sessions, registered MCP tools and live Chrome. Chrome opened equal filenames in different folders, followed the correct editor target, refreshed after a disk edit, and rendered a selected offline Docs snapshot without a live request. An export without Docs omitted the files. Tested exact paths, Markdown rules and byte-preserving title edits in the shared store.

The complete CI test profile passed locally with the pinned Bun runtime: 3,189 parallel tests and 473 serial browser DOM tests passed, 13 skipped. The final HTTP validation change was verified again against the combined worktree. Type checking, Biome and the production build also passed.

Two Markdown thematic breaks can surround ordinary prose. The reader and body editor now preserve that prose and both rules. Only YAML mappings, empty or comment-only headers, and explicitly labeled YAML blocks count as metadata. Confirmed with the packaged CLI and the shared parser, identity and recursive Docs suites.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
The project Docs folder now lists ordinary Markdown alongside managed documents. People can open an ordinary file by its docs-relative path and edit its title or body without renaming it or assigning an ID. CLI, the interactive reader, MCP and the live browser share Core lookup and edits. Selected static exports include these files as read-only documents.
<!-- SECTION:FINAL_SUMMARY:END -->
