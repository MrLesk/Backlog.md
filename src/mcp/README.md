# Backlog.md MCP Implementation (MVP)

This directory exposes a minimal stdio MCP surface so local agents can work with backlog.md without duplicating business
logic.

## What’s included

- `server.ts` / `createMcpServer()` – bootstraps a stdio-only server that extends `Core` and registers task, milestone, Definition of Done defaults, and document tools (`task_*`, `milestone_*`, `definition_of_done_defaults_*`, `document_*`) for MCP clients.
- `tasks/` – consolidated task tooling that delegates to shared Core helpers (including plan/notes/AC editing).
- `documents/` – document tooling layered on `Core`’s document helpers for list/view/create/update/archive/restore/delete/search flows, including docs-directory-relative path metadata.
- `tools/dependency-tools.ts` – dependency helpers reusing shared builders.
- `resources/` – lightweight resource adapters for agents.
- `guidelines/mcp/` – task workflow content surfaced via MCP.

Everything routes through existing Core APIs so the MCP layer stays a protocol wrapper.

## Record ownership

In a project, `decision_list`, `decision_view`, `decision_create`, and `decision_update` work with that project's decisions. IDs returned by `task_promote_answer` can be used with `decision_view`.

When MCP starts in a workspace, `workspace_document_list`, `workspace_document_view`, `workspace_document_create`, and `workspace_document_update` operate on its shared documents. The corresponding `workspace_decision_*` tools operate on its shared decisions. To move a project decision to the workspace, call `workspace_decision_promote` with the exact `projectId` from `workspace_list_projects` and the decision's `id` in that project. The tool returns the workspace decision and removes the project copy.

`document_list` and `document_search` return the selector for each document. Pass that value as `id` to view or update it. For ordinary Markdown files, use the listed selector, such as `./guides/README.md`. The `./` prefix selects the exact docs-relative path even when a managed document has the same ID. A bare value resolves to a managed ID first. Supply `title`, `content`, or both to update a file in place. Archive, restore and delete apply only to managed documents.

For managed documents, `document_update` requires `content`. Its optional `path` names a subdirectory under the configured docs directory, for example `guides/setup`.
Created and updated document responses include the persisted docs-relative file path. Absolute paths and traversal
segments such as `..` are rejected by the shared core/filesystem path handling.

`document_archive` calls `Core.archiveDocument`, the function behind `backlog doc archive`. The document's file moves
unchanged to the same relative path under `backlog/archive/docs/`, its ID stays reserved, and the document stays
viewable and becomes read-only. No task is changed: the result names the tasks and drafts whose documentation list names
the moved file.

`document_restore` and `document_delete` call `Core.restoreDocument` and `Core.deleteDocument`, the functions behind
`backlog doc restore` and `backlog doc delete`. Restore moves an archived document's file back, unchanged, to the same
relative path under `backlog/docs/`. Delete works only on an archived document, asks no question, removes its file and
releases its ID; the result names the tasks and drafts whose documentation list names the removed file.

## Choose a project from a workspace

Start `backlog mcp start` in the folder containing `backlog-workspace.yml`, or run `backlog --workspace-file team.yml mcp start`. Read `backlog://workflow/overview` and call `workspace_list_projects` for the available project keys. Use `workspace_project_tools` with a `projectId` to discover its tools and their configured fields. Send the same `projectId`, tool name, and arguments to `workspace_project_call`. Concurrent requests each operate on their selected project. To pin an entire session to one project, use `backlog mcp start --cwd <checkout>`.

## Development workflow

```bash
# Run the stdio server from the repo
bun run cli mcp start

# Or via the globally installed CLI
backlog mcp start

# Tests
bun test src/test/mcp-*.test.ts
```

The test suite keeps to the reduced surface area and focuses on happy-path coverage for tasks, dependencies, and server
bootstrap.
