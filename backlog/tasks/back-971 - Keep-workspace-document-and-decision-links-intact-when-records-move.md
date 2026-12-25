---
id: BACK-971
title: Keep workspace document and decision links intact when records move
status: Done
assignee:
  - '@codex'
created_date: '2026-12-13T21:35:45Z'
updated_date: '2026-12-13T22:48:57Z'
field_updated_at:
  status: '2026-12-13T22:48:57.830Z'
  content: '2026-12-13T22:48:57.830Z'
labels: []
dependencies: []
references:
  - src/core/workspace-records.ts
  - src/core/record-links.ts
  - dependencies
  - file-storage
modified_files:
  - src/test/workspace-records.test.ts
  - src/utils/record-reference.ts
  - src/core/record-links.ts
  - src/markdown/task-questions.ts
  - src/types/index.ts
  - src/utils/decision-source-question.ts
  - src/file-system/operations.ts
  - src/core/backlog.ts
  - src/core/superproject-queries.ts
  - src/ui/app-shell.ts
  - src/ui/superproject-session.ts
  - src/ui/components/question-decision.ts
  - src/server/project.ts
  - src/server/index.ts
  - src/core/workspace-links.ts
  - src/core/workspace-records.ts
  - src/core/task-detail.ts
  - src/core/task-lifecycle.ts
  - src/test/web-records-2-0.test.tsx
  - src/web/lib/workspace.ts
  - src/web/components/RecordProjects.tsx
  - src/web/utils/task-id-links.ts
  - src/web/components/MermaidMarkdown.tsx
  - src/web/components/TaskReferences.tsx
  - src/web/components/TaskFileList.tsx
  - src/web/components/DecisionStatus.tsx
  - src/web/components/RecordPage.tsx
  - src/web/components/QuestionDecision.tsx
  - src/web/components/DecisionPageLayout.tsx
  - src/formatters/decision-plain-text.ts
  - src/cli.ts
  - src/guidelines/cli-instructions/records.md
  - src/ui/superproject-tui.ts
  - src/core/workspace.ts
  - src/file-system/workspace.ts
  - src/commands/workspace.ts
  - src/commands/watch-json.ts
  - src/ui/superproject-overview-model.ts
  - src/core/workspace-watch.ts
  - src/core/record-backlinks.ts
  - src/web/components/DecisionDetail.tsx
  - src/markdown/parser.ts
type: bug
ordinal: 550000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Promoting or demoting a record can leave its old ID on a task. Reusing the number then silently points the task at an unrelated record. A project answer promoted to a decision also loses its working link. Keep references attached to the record as it moves between shared and project storage.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 A move in either direction updates references to the selected document or decision in the workspace checkouts, including task and draft links, managed path references and recognized Markdown mentions. Unrelated projects, URLs, code samples and unrelated text are preserved.
- [x] #2 The original task and decision created from an answer still identify each other after a move. Promoting the same answer again opens its existing decision.
- [x] #3 Task details and backlinks resolve the correct project and record even when local and shared IDs collide or the old ID is reused.
- [x] #4 Interrupted or conflicting writes cannot silently leave a reference pointing at another record. Verify the supported move and recovery paths, document the link form and check the affected interfaces.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Reproduce both moves with a shared and local record using the same number, then reuse the old number. Cover a promoted answer and its source, historical tasks and drafts, explicit path links and Markdown examples.
2. Keep local IDs short. Use the existing workspace project key and :: separator for links across projects, with . for shared records. Resolve only configured projects. Update incoming links and preserve the original targets of mentions within the moving file. Preserve unrelated Markdown.
3. Collect and check the affected files while moving. Apply the edits with record locks and checked writes before removing the source. Keep move retries and Git behavior. Leave existing decision replacement restrictions in place.
4. Verify CLI output, task and record details, browser navigation and the terminal. Document the notation and run regression, quality and simplicity reviews.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Reproduced stale links when a project or workspace reuses a document or decision ID, including decisions made from task answers. Tested with separate Vienna, Graz and library records through the CLI, browser server, Chrome and TUI. Checked backlinks, draft and historical links, code, paths, URLs, changed checkouts, interrupted writes and a forced Git failure. On retry Git committed the corrected link without including a separate staged file. Verified a nested terminal session keeps the original workspace and stale browser answer URLs reject another project with identical IDs.

Bun types, TypeScript, Biome, 146 focused CLI, domain, server and terminal cases, 53 web cases and the interactive terminal suite (11) passed. Five CLI cases first timed out during high machine load. All passed at the original 10s limit when their three suites were rerun. Cold and full-context reviews and Code Hygiene completed. Reusing verified project readers brought the Storefront document median down from 209 ms during development to 54 ms in the same Orbit fixture, against 45 ms before cross-project backlinks.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Moving a document or decision now updates task and draft fields, answer links and prose mentions in workspace checkouts. Local links stay short. Links across projects name their owner. Readers use the same project keys for task details, backlinks, decisions and their original answers. Moves check the files before removing the source and preserve evidence for recovery. The shipped guide explains how to open a moved link.
<!-- SECTION:FINAL_SUMMARY:END -->
