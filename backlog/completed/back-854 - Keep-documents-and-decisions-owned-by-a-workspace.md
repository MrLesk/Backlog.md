---
id: BACK-854
title: Keep documents and decisions owned by a workspace
status: Done
assignee:
  - '@codex'
created_date: '2026-11-30T21:15:00Z'
updated_date: '2026-11-30T21:38:00Z'
labels: []
dependencies: []
references:
  - src/file-system/workspace.ts
  - src/file-system/operations.ts
  - src/core/workspace.ts
  - src/cli.ts
modified_files:
  - src/file-system/workspace.ts
  - src/core/backlog.ts
  - src/file-system/operations.ts
  - src/types/index.ts
  - src/markdown/parser.ts
  - src/core/workspace-records.ts
  - src/commands/workspace.ts
  - src/cli.ts
  - src/test/workspace-records.test.ts
  - src/commands/help-schema.ts
  - src/formatters/json-output.ts
  - README.md
  - src/utils/backlog-directory.ts
  - src/core/workspace.ts
  - src/guidelines/cli-instructions/workspace.md
ordinal: 447000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
People using several independent projects need shared records that belong to their workspace. They can explicitly move a decision out of a project when its scope changes.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The workspace config supports its own backlog, .backlog or custom storage. Workspace docs and decisions are editable and are not listed when opening a project directly.
- [x] #2 CLI supports creating, reading and editing workspace records and moving a selected project's decision to the workspace. A successful move removes its project copy and preserves its content.
- [x] #3 A project-specific decision takes priority when both scopes apply; matching bare IDs alone do not pick a record across scopes.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Read the records folder from the workspace manifest and bind existing record operations to it. Reuse the CLI doc and decision commands in this scope. Move a selected decision under source and destination locks with an allocated workspace ID, preserving content and references to its owning project. Exercise creation, editing, namespace collisions and the move in isolated project and workspace folders.
<!-- SECTION:PLAN:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Workspace doc and decision commands use their own Markdown store, and opening a project directly shows only its records. Moving a decision preserves the original body and metadata, assigns a workspace ID, and removes the project copy. CLI tests covered fresh launches, explicit manifests, storage collisions, and interrupted moves. Type checking, Biome, focused tests and both independent reviews passed.

A replacement link belongs to one project or workspace. Promotion refuses either end of a project replacement link until it is cleared. Both decisions can then move and be linked again with their workspace IDs. Verified from two workspaces listing the same checkout, including an archived referring decision and later reuse of project IDs.
<!-- SECTION:FINAL_SUMMARY:END -->
