---
id: BACK-849
title: Reserve Ready for tasks that can be started
status: Done
assignee:
  - '@codex'
created_date: '2026-11-30T21:15:00Z'
updated_date: '2026-11-30T21:32:00Z'
labels: []
dependencies: []
references:
  - src/utils/readiness.ts
  - src/core/workspace.ts
  - src/web/lib/workspace-overview.ts
modified_files:
  - src/test/readiness.test.tsx
  - src/test/readiness-surface-agreement.test.ts
  - src/test/cli-task-list.test.ts
  - src/test/web-workspace-overview.test.tsx
  - src/utils/terminal-status.ts
  - src/utils/readiness.ts
  - src/core/workspace.ts
  - src/web/lib/workspace-overview.ts
  - src/web/components/WorkspaceOverview.tsx
  - src/web/App.tsx
  - src/web/components/TaskToolbar.tsx
  - README.md
  - CLI-INSTRUCTIONS.md
  - src/formatters/json-output.ts
  - src/cli.ts
  - src/mcp/utils/schema-generators.ts
  - src/guidelines/mcp/overview.md
  - src/test/web-task-detail-deeplink.test.tsx
  - src/test/web-tasks-page.test.tsx
  - src/core/backlog.ts
  - src/test/web-app-open-detail-refresh.test.tsx
ordinal: 442000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
People and agents need a reliable list of work to pick up, including in projects with custom status names.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Only active tasks in the first configured status with satisfied dependencies appear in Ready. Starting work removes a task from Ready.
- [x] #2 Ready and Up next use the shared rule. Existing dependency blocker details remain available for started work.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Limit the shared Ready verdict to the first configured status while preserving the dependency details for work already started.
2. Have workspace Overview rows carry the Core verdict and use it to populate Up next. Update the CLI, MCP, browser and public documentation to match.
3. Exercise custom statuses, blocked and completed dependencies, rendered Up next and the shared surface contracts. Check types and lint.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Regression tests first reproduced started tasks appearing in Ready and the workspace Overview using a separate rule. The checked surfaces cover custom statuses, unresolved and archived dependencies, equal task IDs in different projects, and board moves with a disconnected socket.

The Overview uses the working-copy identity index for both counts and dependency collisions. A regression reproduced an ambiguous completed prerequisite appearing Ready before the fix. All 46 readiness, workspace, and branch-loader checks passed after the change.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Ready now selects tasks in the first configured status whose dependencies are complete. Workspace Up next reads the same verdict. Started tasks still report unfinished dependencies. Verified with the shared CLI, MCP, TUI and browser agreement tests, interactive terminal filter, List and Board interactions, live workspace Overview, TypeScript and Biome.
<!-- SECTION:FINAL_SUMMARY:END -->
