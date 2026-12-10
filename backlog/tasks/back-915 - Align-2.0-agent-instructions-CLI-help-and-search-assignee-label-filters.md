---
id: BACK-915
title: Align 2.0 agent instructions, CLI help, and search assignee/label filters
status: Done
assignee:
  - '@antigravity'
created_date: '2026-12-09T22:35:44Z'
updated_date: '2026-12-09T22:46:06Z'
labels: []
dependencies: []
references:
  - src/cli.ts
  - src/core/superproject-queries.ts
  - src/ui/root-entry.ts
  - src/guidelines/cli-instructions/overview.md
  - CLI-INSTRUCTIONS.md
modified_files:
  - src/cli.ts
  - src/core/superproject-queries.ts
  - src/commands/subproject-read.ts
  - src/ui/root-entry.ts
  - src/guidelines/cli-instructions/overview.md
  - src/guidelines/cli-instructions/workspace.md
  - src/guidelines/cli-instructions/task-creation.md
  - src/guidelines/cli-instructions/task-execution.md
  - src/guidelines/cli-instructions/records.md
  - src/guidelines/human-instructions/overview.md
  - src/guidelines/human-instructions/authoring.md
  - CLI-INSTRUCTIONS.md
  - src/test/cli-search-command.test.ts
  - src/test/cli-guidance.test.ts
priority: high
type: enhancement
ordinal: 495000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Agents and users miss several Backlog.md 2.0 capabilities because question/answer workflows, statistics section/day flags, completed vs archived task browsing, draft/milestone lifecycle commands, and browser static export are missing or incomplete across agent-instructions, CLI --help, human guides, root-entry, and CLI-INSTRUCTIONS.md, while backlog search lacks CLI -a/--assignee and -l/--labels flags already supported by Core search filters.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 backlog search supports -a/--assignee (task filter) and -l/--labels (requiring every listed label across task and document results) across single-project and workspace CLI search with --help coverage and tests
- [x] #2 backlog agent-instructions surfaces task question/answer workflows (--needs-feedback, task ask, task answer, task promote-answer, pre-coding question checks), statistics --section/--days, completed/archived task browsing, search filters, and task comments without bloating overview context
- [x] #3 CLI --help schemas and root-entry cover markdown newline notes on task ask/answer, addHelpSchema and lifecycle notes on draft commands, completed vs archived wording on task list/restore/delete, and the 9-tab workspace TUI description
- [x] #4 Shipped human guides (backlog instructions) and CLI-INSTRUCTIONS.md reflect 50-item default paging, --watch with --plain or --json, ## Dependency Graph output, statistics flags, draft/milestone archive-restore-delete lifecycles, workspace commands, and browser export
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Wire -a/--assignee and -l/--labels into backlog search in src/cli.ts and workspace search in src/core/superproject-queries.ts, with type-narrowing validation and CLI/workspace tests.
2. Update CLI --help schemas in src/cli.ts (task ask/answer markdownFlag, task list/restore/delete completed-vs-archived wording and examples, draft promote/view/archive/restore/delete schemas and lifecycle notes) and workspace TUI banner wording in src/ui/root-entry.ts.
3. Update shipped agent guides (overview.md, workspace.md, task-creation.md, task-execution.md) and human guides (overview.md, authoring.md) plus CLI-INSTRUCTIONS.md to cover Q&A, statistics --section/--days, completed/archived task browsing, search filters, comments, draft/milestone lifecycle, workspace commands, browser export, 50-item paging, and --watch.
4. Run check:types, check, targeted and full relevant tests, and codehygiene review.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Added -a/--assignee and -l/--labels to single-project and workspace CLI search (plus comma-separated --type parsing via parseDelimitedStringList), updated CLI --help schemas and workspace 9-tab root banner, refreshed shipped agent and human guides plus CLI-INSTRUCTIONS.md, and restored records.md archive/delete guide contract phrases broken in BACK-907.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Wired -a/--assignee (task filter) and -l/--labels (all-labels match across task and document results) into single-project and workspace CLI search with incompatible --type validation; added Markdown newline notes on task ask/answer, addHelpSchema and lifecycle notes on draft subcommands, off-board completed/archived task wording and examples on task list/restore/delete, and 9-tab workspace TUI wording in root-entry.ts; updated agent-instructions, human instructions, and CLI-INSTRUCTIONS.md to cover Q&A workflows, statistics --section/--days, completed/archived task browsing, search filters, comments, draft/milestone archive-restore-delete lifecycles, workspace commands, browser export, 50-item default paging, and --watch with --plain or --json. Verified with bun run check:types, bun run check, codehygiene (0 touched squiggles), and 49 passing tests across cli-search-command, cli-guidance, cli-root-entry, agent-instructions, task-type-filtering, and doc/decision archive guide suites.
<!-- SECTION:FINAL_SUMMARY:END -->
