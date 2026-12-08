---
id: BACK-850
title: Ask and answer numbered questions in the task body
status: Done
assignee:
  - '@codex'
created_date: '2026-11-30T21:15:00Z'
updated_date: '2026-11-30T21:26:00Z'
labels: []
dependencies: []
references:
  - src/core/backlog.ts
  - src/markdown/parser.ts
  - src/markdown/serializer.ts
  - src/cli.ts
modified_files:
  - src/types/index.ts
  - src/utils/task-questions.ts
  - src/utils/task-search.ts
  - src/markdown/task-questions.ts
  - src/markdown/parser.ts
  - src/markdown/serializer.ts
  - src/core/backlog.ts
  - src/test/task-questions.test.ts
  - src/markdown/structured-sections.ts
  - CLI-INSTRUCTIONS.md
  - src/cli.ts
  - src/formatters/json-output.ts
  - src/formatters/task-plain-text.ts
  - src/guidelines/agent-guidelines.md
  - src/guidelines/cli-instructions/task-execution.md
  - src/guidelines/cli-instructions/task-finalization.md
  - src/guidelines/mcp/overview-tools.md
  - src/guidelines/mcp/overview.md
  - src/guidelines/mcp/task-execution.md
  - src/guidelines/mcp/task-finalization.md
  - src/mcp/tools/tasks/handlers.ts
  - src/mcp/tools/tasks/index.ts
  - src/mcp/tools/tasks/schemas.ts
  - src/mcp/utils/schema-generators.ts
  - src/mcp/validation/validators.ts
  - src/test/cli-json-output.test.ts
  - src/test/mcp-tasks.test.ts
ordinal: 443000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
A person or agent needs a durable place for a specific question and its answer, separate from a running comment thread.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Questions have stable numbers and one answer each in the Markdown task body. Existing tasks and unrelated body content survive edits.
- [x] #2 CLI and MCP support asking, answering, viewing and finding tasks with unanswered questions. Status, assignee and readiness are independent.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Use the existing locked task update for ask and answer. Store numbered entries in a dedicated readable Markdown body section. Expose one derived feedback filter and update canonical CLI, optional MCP and their shipped guidance. Verify round trips, concurrent or repeated answers, and supported list and detail paths.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Validated question/answer round trips, filtering and status independence through Core, CLI and MCP. A separate cold review found that an unfinished Markdown code fence could hide the first question. Added section-aware reading and regressions covering managed and legacy task bodies. The interactive task detail and web surfaces are delivered in BACK-851.

A fenced example of a complete Q&A section exposed a legacy Description read bug: the parser hid the sample and following paragraph. The red regression now passes for reading, asking a real question, and editing notes. Task body readers and writers use the same Markdown section boundaries. Reverified 297 tests across 17 files, type checking and Biome.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Added task ask and answer commands, optional MCP tools, structured detail output, and a shared needs-feedback filter. The locked task update assigns stable question numbers and allows one answer per question. Questions and answers live entirely in the task body. Existing metadata, comments, and readiness are independent. Cold and full-context reviews are complete. Verified 185 focused tests across eight files, type checking and Biome.
<!-- SECTION:FINAL_SUMMARY:END -->
