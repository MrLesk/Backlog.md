---
id: BACK-1155
title: Keep multiple answers on a task question
status: Done
assignee:
  - '@codex'
created_date: '2026-12-26T18:36:21Z'
updated_date: '2026-12-26T18:51:51Z'
field_updated_at:
  status: '2026-12-26T18:51:51.539Z'
  content: '2026-12-26T18:51:51.539Z'
labels: []
dependencies: []
references:
  - https://github.com/MrLesk/Backlog.md/issues/1432
  - src/markdown/task-questions.ts
  - src/core/task-lifecycle.ts
modified_files:
  - CLI-INSTRUCTIONS.md
  - src/cli.ts
  - src/core/backlog.ts
  - src/core/overview.ts
  - src/core/statistics-tasks.ts
  - src/core/statistics-time.ts
  - src/core/task-lifecycle.ts
  - src/formatters/json-output.ts
  - src/formatters/task-plain-text.ts
  - src/guidelines/cli-instructions/records.md
  - src/guidelines/cli-instructions/task-execution.md
  - src/guidelines/human-instructions/authoring.md
  - src/markdown/task-questions.ts
  - src/test/cli-and-workspace-statistics.test.ts
  - src/test/cli-doc-decision-board.test.ts
  - src/test/cli-json-output.test.ts
  - src/test/promote-task-answer.test.ts
  - src/test/server-drafts-endpoint.test.ts
  - src/test/statistics-tui-model.test.ts
  - src/test/statistics.test.ts
  - src/test/tui-app-shell.test.ts
  - src/test/tui-statistics.test.ts
  - src/test/web-draft-editing.test.tsx
  - src/test/web-statistics-studio.test.tsx
  - src/test/web-task-detail-deeplink.test.tsx
  - src/test/web-tasks-page.test.tsx
  - src/test/web-workspace-overview.test.tsx
  - src/types/index.ts
  - src/ui/app-shell.ts
  - src/ui/components/question-decision.ts
  - src/ui/components/task-questions.ts
  - src/ui/task-viewer-with-search.ts
  - src/utils/task-questions.ts
  - src/utils/task-search.ts
  - src/web/components/QuestionDecision.tsx
  - src/web/components/StatisticsSections.tsx
  - src/web/components/TaskDetails.tsx
  - src/web/components/TaskQuestions.tsx
  - src/web/lib/api.ts
type: feature
ordinal: 699000
workflow_history:
  - at: '2026-12-26T18:36:24Z'
    status: In Progress
  - at: '2026-12-26T18:51:51Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3, 4], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
People and agents can give different answers to one question. Keep each contribution with the question and make it clear which answer informed a project decision.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Adding an answer appends a numbered entry with its timestamp and optional author. Existing single answers remain readable without a file migration.
- [x] #2 The first answer clears the open question. The CLI, JSON answers list, search, activity, terminal and browser keep all answers in order.
- [x] #3 Promotion of a question with several answers requires an explicit number and uses that answer. Later replies do not change the linked decision.
- [x] #4 Task questions and their answers render Markdown in the browser, including on open and answered questions.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Repeat the existing Answered block in task Markdown. Use its one-based order for A1, A2 and later answers. Keep one decision per question and retain the selected answer number. Extend the shared core, commands and views. Verify storage, feedback, promotion, rendering and old single-answer records.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
The second CLI answer failed before the change. Verified ordered replies, old Markdown, A1 and A2 promotion, retries, status, statistics, browser Markdown, read-only views, workspace and JSON flows. Type checks, lint, build and both reviews passed. Two unrelated terminal workspace watcher cases also fail on unchanged main and are tracked in BACK-1158. Schema 3 replaces the singular answer field by maintainer request.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Questions keep all replies in order. The first reply clears feedback, and one selected answer can be promoted. The browser renders Markdown for questions and replies. JSON commands use schema 3.
<!-- SECTION:FINAL_SUMMARY:END -->
