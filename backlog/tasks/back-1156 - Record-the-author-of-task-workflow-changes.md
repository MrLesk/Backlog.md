---
id: BACK-1156
title: Record the author of task workflow changes
status: Done
assignee:
  - '@codex'
created_date: '2026-12-26T18:47:41Z'
updated_date: '2026-12-26T18:54:06Z'
field_updated_at:
  content: '2026-12-26T18:54:06.826Z'
  status: '2026-12-26T18:54:06.826Z'
labels: []
dependencies: []
references:
  - https://github.com/MrLesk/Backlog.md/issues/1428
modified_files:
  - CLI-INSTRUCTIONS.md
  - src/cli.ts
  - src/core/backlog.ts
  - src/core/task-lifecycle.ts
  - src/core/workflow-history.ts
  - src/formatters/json-output.ts
  - src/formatters/task-plain-text.ts
  - src/guidelines/cli-instructions/task-execution.md
  - src/guidelines/human-instructions/authoring.md
  - src/markdown/parser.ts
  - src/test/cli-task-view-edit.test.ts
  - src/test/server-search-endpoint.test.ts
  - src/test/task-workflow-history.test.ts
  - src/test/web-task-details-unsaved-navigation.test.tsx
  - src/types/index.ts
  - src/types/task-edit-args.ts
  - src/utils/task-edit-builder.ts
  - src/web/components/TaskDetails.tsx
  - src/web/lib/api.ts
type: feature
ordinal: 700000
workflow_history:
  - at: '2026-12-26T18:47:44Z'
    status: In Progress
  - at: '2026-12-26T18:54:06Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
A person or agent can name who made a change. Use --author for comments, questions, answers and history. Assignees describe ownership and cannot identify who changed the record.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The CLI accepts --author for task creation, status and checklist edits, promotion, demotion and task or draft comments. The old comment flag is removed.
- [x] #2 Each new history entry and comment made by the same command carries the supplied name. No name is inferred and no change is recorded for a name alone.
- [x] #3 Task Markdown, plain text and JSON show the self-reported author on labeled entries. Help and human and agent instructions use the shared flag.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Follow history creation and serialization, update the supported CLI commands and read views together, and test combined changes and unchanged records in an isolated project.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
The current task history readers are plain text and JSON. The browser and terminal have no separate history view. Keep the scope of issue #1428 to existing readers.

The new flow failed on the old CLI. The focused tests now cover 123 cases across workflow, branch history, comments, browser edits and server updates. Checked compiled help for all seven commands, agent instructions, types, lint, build and code hygiene.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Use --author for comments, questions, answers and changes to status and checklists. The same optional name follows direct moves between task and draft. Readers identify the label as self-reported.
<!-- SECTION:FINAL_SUMMARY:END -->
