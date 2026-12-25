---
id: BACK-852
title: Promote a task answer to a project decision
status: Done
assignee:
  - '@codex'
created_date: '2026-11-30T21:15:00Z'
updated_date: '2026-11-30T21:30:00Z'
labels: []
dependencies: []
references:
  - src/core/backlog.ts
  - src/web/components/DecisionReader.tsx
  - src/mcp/tools/tasks/index.ts
modified_files:
  - src/server/project.ts
  - src/web/lib/api.ts
  - src/types/index.ts
  - src/utils/decision-source-question.ts
  - src/markdown/parser.ts
  - src/markdown/serializer.ts
  - src/formatters/decision-plain-text.ts
  - src/formatters/json-output.ts
  - src/web/components/QuestionDecision.tsx
  - src/web/lib/task-links.ts
  - src/web/components/TaskLink.tsx
  - src/web/App.tsx
  - src/web/components/DecisionDetail.tsx
  - src/web/components/DecisionReader.tsx
  - src/core/backlog.ts
  - src/cli.ts
  - src/mcp/tools/tasks/schemas.ts
  - src/mcp/tools/tasks/index.ts
  - src/guidelines/cli-instructions/task-execution.md
  - src/guidelines/mcp/task-execution.md
  - src/test/web-decision-log.test.tsx
  - src/ui/components/question-decision.ts
  - src/markdown/task-questions.ts
  - src/formatters/task-plain-text.ts
  - src/test/server-workspace.test.ts
  - src/test/promote-task-answer.test.ts
  - src/ui/components/task-questions.ts
  - src/web/components/TaskQuestions.tsx
  - src/web/components/TaskDetails.tsx
  - src/core/task-detail.ts
  - src/web/components/SourceQuestionProperty.tsx
  - src/test/mcp-server.test.ts
ordinal: 445000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
An answer can settle a project convention worth keeping beyond its original task.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 An answered question can create one proposed project decision with editable content, linking both ways without removing the answer.
- [x] #2 CLI, MCP, browser and terminal support promotion, follow the source, and handle repeated requests without silently creating duplicates.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Hold the task and decision-allocation locks. Save the pending decision ID with the answered question, write the decision with its source question, then publish the return link. A retry resolves the same pending ID.
2. Add CLI and MCP promotion commands, body/source links, and Fable’s editable review in the browser and terminal.
3. Exercise repeated promotion, source links, moved/deleted decisions, and scoped changes through focused tests.
<!-- SECTION:PLAN:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
People and agents can turn an answer into one project decision. They can edit the proposed title and text, keep the original answer, and follow the link in either direction. A retry finishes an interrupted write. Reused record IDs and tasks on other branches cannot lead to unrelated records. Verified with 96 focused non-DOM tests, 61 DOM and routing tests, TypeScript, Biome, dark desktop and mobile browsers, and an interactive terminal.
<!-- SECTION:FINAL_SUMMARY:END -->
