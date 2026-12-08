---
id: BACK-855
title: Manage workspace records in the browser terminal and MCP
status: Done
assignee:
  - '@codex'
created_date: '2026-11-30T21:15:00Z'
updated_date: '2026-11-30T21:46:00Z'
labels: []
dependencies: []
references:
  - src/server/project.ts
  - src/web/components/WorkspacePage.tsx
  - src/mcp/server.ts
  - src/commands/workspace.ts
modified_files:
  - src/cli.ts
  - src/commands/workspace.ts
  - src/core/backlog.ts
  - src/core/task-detail.ts
  - src/core/workspace-records.ts
  - src/file-system/watch-project-records.ts
  - src/formatters/decision-plain-text.ts
  - src/guidelines/cli-instructions/workspace.md
  - src/markdown/parser.ts
  - src/markdown/serializer.ts
  - src/markdown/task-questions.ts
  - src/mcp/README.md
  - src/mcp/server.ts
  - src/mcp/tools/decisions/index.ts
  - src/mcp/tools/documents/handlers.ts
  - src/mcp/tools/documents/index.ts
  - src/mcp/tools/workspace/index.ts
  - src/mcp/tools/workspace/records.ts
  - src/server/index.ts
  - src/server/project.ts
  - src/server/record-events.ts
  - src/server/record-responses.ts
  - src/server/record-routes.ts
  - src/test/mcp-scoped-decisions.test.ts
  - src/test/mcp-server.test.ts
  - src/test/mcp-workspace-records.test.ts
  - src/test/server-workspace-overview-live.test.ts
  - src/test/server-workspace-records.test.ts
  - src/test/server-workspace.test.ts
  - src/test/tui-workspace-records-pty.test.ts
  - src/test/web-app-open-detail-refresh.test.tsx
  - src/types/index.ts
  - src/ui/markdown-document.ts
  - src/ui/workspace-records.ts
  - src/utils/decision-source-question.ts
  - src/web/components/DecisionDetail.tsx
  - src/web/components/DecisionEditor.tsx
  - src/web/components/DecisionReader.tsx
  - src/web/components/RecordArchive.tsx
  - src/web/components/RecordReadActions.tsx
  - src/web/components/WorkspaceNavigation.tsx
  - src/web/components/WorkspacePage.tsx
  - src/web/components/WorkspaceRecords.tsx
  - src/web/contexts/BrowserAccessContext.tsx
  - src/web/contexts/WorkspaceContext.tsx
  - src/web/lib/api.ts
  - src/web/main.tsx
  - src/test/test-utils.ts
ordinal: 448000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
People and agents working at workspace level need to manage shared records and move a decision from one selected project.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Workspace Docs and Decisions and the project-to-workspace move are accessible in browser, terminal UI and MCP through the same domain operations.
- [x] #2 Opening projects directly and published read-only views respects the project boundary. Workspace users see the owning scope for records and can verify a promotion.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Bind the existing record commands and browser readers to the workspace record Core from the manifest. Use an explicit move action only in the project view of that workspace. Add matching terminal and MCP adapters and exercise the workflows with separate project and workspace stores.

Provide an explicit workspace browse terminal command. Let people read, create and edit workspace records and confirm a move from a named project using the same scoped Core as the CLI.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Verified workspace and project isolation through HTTP, MCP, a real interactive terminal and a compiled browser. Tested ID collisions, a removed project, reused task and decision IDs and recovery of older records. A cold review caught extra project loading and unclear restore guidance; both were corrected. A full-context review verified the stale source-question link fix.

Linux CI reproduced the workspace terminal test missing the selected Quit label when the terminal colored its selection mark. The pseudo-terminal test helper now matches visible prompt text. The colored-terminal reproduction failed before the change and passed after it.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Workspace Docs and Decisions reuse the project record readers, editors and Core operations. The browser, terminal and MCP can move a decision from a chosen project to the workspace. A shared decision links back to a question only while the original promotion still matches. Types, Biome, focused record tests and real browser and terminal walkthroughs passed.
<!-- SECTION:FINAL_SUMMARY:END -->
