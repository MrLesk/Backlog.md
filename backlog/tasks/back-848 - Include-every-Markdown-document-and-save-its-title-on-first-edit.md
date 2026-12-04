---
id: BACK-848
title: Include every Markdown document and save its title on first edit
status: Done
assignee:
  - '@codex'
created_date: '2026-11-30T21:14:00Z'
updated_date: '2026-11-30T21:21:00Z'
labels: []
dependencies: []
references:
  - src/file-system/operations.ts
  - src/markdown/document-file.ts
  - src/core/content-store.ts
  - src/ui/tui.ts
modified_files:
  - src/test/content-store.test.ts
  - src/test/document-archive.test.ts
  - src/test/docs-recursive.test.ts
  - src/markdown/document-file.ts
  - src/file-system/operations.ts
  - src/core/content-store.ts
  - src/test/markdown.test.ts
  - CLI-INSTRUCTIONS.md
  - src/test/server-documents-endpoint.test.ts
  - src/test/cli-doc-view.test.ts
  - src/ui/tui.ts
  - src/ui/markdown-document.ts
  - src/core/backlog.ts
  - src/cli.ts
ordinal: 441000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
People bring existing Markdown notes into their docs directory and expect to edit any of them without renaming files or losing metadata.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Hidden and nested Markdown files in the docs folder are discoverable wherever ordinary documents are visible, with existing path containment intact.
- [x] #2 Saving a headerless file adds title front matter even for a body-only change, preserving filename, body and unrelated fields.
- [x] #3 From the interactive terminal document list or reader, a person can edit the title and body of an ordinary Markdown file through the same Core update.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Match the Docs scanner and live watcher on all Markdown paths, retaining archive separation, lookup and symlink handling.
2. Save the displayed title as front matter on the first edit of a headerless file. Keep its exact path, body and surrounding metadata.
3. Exercise discovery, live updates and first saves through existing tests and the CLI, MCP and browser entry points.

4. Connect an Edit action in the terminal reader to a title and multiline body prompt with shared Core saving.
<!-- SECTION:PLAN:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
The Docs scanner and live store include hidden and nested Markdown files with case-insensitive extensions. A first body-only edit writes the previously displayed title as front matter. The terminal reader now edits title and body through Core. Existing record paths, unrelated YAML and publisher-selected export sections are preserved. Verified with the built CLI and MCP on a hidden .MD file, a real terminal edit, Chrome workspace edits with matching filenames in two projects, and offline export navigation. Type checks, Biome, the build, 226 focused tests and seven separate DOM tests passed.
<!-- SECTION:FINAL_SUMMARY:END -->
