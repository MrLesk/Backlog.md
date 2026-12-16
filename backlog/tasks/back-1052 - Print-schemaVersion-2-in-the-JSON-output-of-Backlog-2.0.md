---
id: BACK-1052
title: Print schemaVersion 2 in the JSON output of Backlog 2.0
status: Done
assignee:
  - '@claude'
created_date: '2026-12-15T22:23:49Z'
updated_date: '2026-12-16T00:26:21Z'
field_updated_at:
  status: '2026-12-16T00:24:27.975Z'
  assignee: '2026-12-16T00:06:55.314Z'
  content: '2026-12-16T00:26:21.401Z'
labels: []
dependencies:
  - BACK-1004
  - BACK-1005
references:
  - CLI-INSTRUCTIONS.md
  - src/formatters/json-output.ts
modified_files:
  - src/formatters/json-output.ts
  - src/commands/workspace.ts
  - src/commands/task-flow.ts
  - src/test/cli-json-output.test.ts
  - src/test/cli-doc-decision-board.test.ts
  - src/test/cli-and-workspace-statistics.test.ts
  - CLI-INSTRUCTIONS.md
type: bug
ordinal: 631000
workflow_history:
  - at: '2026-12-15T22:23:51Z'
    status: To Do
  - at: '2026-12-16T00:06:55Z'
    from: To Do
    status: In Progress
  - at: '2026-12-16T00:19:54Z'
    checked: {ac: [1, 3, 4], dod: [1, 2, 3]}
  - at: '2026-12-16T00:24:27Z'
    from: In Progress
    status: Done
    checked: {ac: [2]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The JSON contract shipped with v1.57.4 says that removing, renaming or retyping a documented field, or changing what it means, requires a new schemaVersion. Backlog 2.0 already removed `project` from task entries (BACK-889), replaced document `type` and `tags` with `labels` (BACK-904) and gives `project` a new meaning in workspace entries, while every command still prints schemaVersion 1. A script written against 1.x cannot tell which shape it receives. The maintainer decided on 2026-12-15 that 2.0 prints schemaVersion 2.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Every JSON output that carries a schemaVersion prints 2, in a project and at a workspace root, including `--watch` output.
- [x] #2 CLI-INSTRUCTIONS.md, where the JSON contract is documented, shows schemaVersion 2 and lists the fields that changed since version 1.
- [x] #3 The documented rule that removing, renaming, retyping or changing a field needs a new schemaVersion stays, stated for version 2.
- [x] #4 No JSON output prints schemaVersion 1 any more.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Add one exported constant JSON_SCHEMA_VERSION = 2 in src/formatters/json-output.ts and use it in every --json envelope: the eleven builders there, workspace list (src/commands/workspace.ts) and task flow (src/commands/task-flow.ts). Workspace roots and task list --watch reuse these builders, so they follow.
2. Update the existing contract tests that pin schemaVersion 1 to pin 2 (cli-json-output, cli-doc-decision-board, cli-and-workspace-statistics). No per-command tests.
3. Build the change list from evidence: run the v1.57.4 source and current source on copies of one fixture and compare every shipped JSON output (task list, task view, task <id>, draft list, decision list, decision view, search).
4. CLI-INSTRUCTIONS.md, Stable JSON output: table shows 2, add a short list of changes since version 1, restate the new-version rule and the search score note for version 2. Shipped guides carry no schemaVersion today; check and report.
5. Run check:types, check, focused and full tests, codehygiene, then commit.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Every --json envelope now takes its version from JSON_SCHEMA_VERSION (2) in src/formatters/json-output.ts: the eleven builders there plus workspace list (src/commands/workspace.ts) and task flow (src/commands/task-flow.ts). Workspace roots, the view commands at a workspace root and task list --watch reuse these builders. grep shows no other schemaVersion literal in src except StatisticsSnapshot.schemaVersion in src/core/statistics*.ts, an internal snapshot field the web API returns and the CLI never prints (statisticsJson builds its own envelope).

Change list evidence: ran the v1.57.4 source (git archive into scratch) and the current source on copies of one fixture made with v1.57.4 (three tasks, one started, one with a dependency; a draft; doc-1 with type guide and tags; an ordinary Markdown file; an accepted decision) and diffed every shipped output: task list (with and without --max-count), task view, task <id>, draft list, decision list, decision view, search for tasks, documents, the file and decisions. Differences found: project removed from tasks and drafts; isReady false for the started task; document type and tags replaced by labels (old tags are not read into labels); the ordinary file gained kind file, selector and id null and lost type, tags, createdAt, updatedAt; additive needsFeedback, task view questions, workflowHistory, decisions, resolvedDecisions, decisionNotices, decision view capabilities, lineage, referencedBy. Envelopes, paging fields and every other value were identical.

Shipped guides (src/guidelines) never mention schemaVersion or the JSON field contract, in v1.57.4 or now; the contract lives only in CLI-INSTRUCTIONS.md, so the change list is there and no guide text needed a version change.

The pins updated to 2 fail on the unchanged source (10 failures in cli-json-output, cli-doc-decision-board, cli-and-workspace-statistics) and pass with the change.

Verification: a scratch script ran all fifteen --json commands (task list, task list --max-count 1, task view, task <id>, task flow, draft list, doc list, doc view, doc search, decision list, decision view, decision search, search, statistics, workspace list) and the first task list --json --watch snapshot, in a project and at a workspace root; every output printed schemaVersion 2. Focused tests (cli-json-output, cli-doc-decision-board, cli-and-workspace-statistics, workspace-list, cli-json-watch, cli-task-flow, cli-records-2-0): 71 pass. bun run check .: clean. bun run check:types in this nested worktree reports 27 errors in untouched files (NonSharedBuffer vs Uint8Array from the parent checkout's @types/node); a clean scratch copy of the base commit plus the changed files passes with no errors in 515 files. Full bun run test: 1912 pass, 5 fail: the three known update-nix failures (local Node v24), plus docs-recursive "opens and edits the exact filename returned on this filesystem" and server-project-files "reads the same file as the host filesystem when a parent segment follows a linked folder", which both pass alone (31 pass) and touch no JSON output; another agent's full suite and PTY tests ran on the machine at the same time.

Coordinator answered Q1: CLI-INSTRUCTIONS.md is the one documented JSON contract, so AC #2 now names it. Added task flow --json (kind task-flow, projects) and workspace list --json (kind workspace-list, projects) to the envelope table; both rows match the real top-level keys printed in a project and at a workspace root. Rebased onto origin/main 479cfa98 and ran bun install --frozen-lockfile in the worktree: bun run check:types passes with no errors in 515 files, bun run check . is clean, the focused JSON tests pass (71), and docs-recursive plus server-project-files pass (31).

task flow --json now prints through printJson like every other command, so it is pretty-printed with a trailing newline as CLI-INSTRUCTIONS.md says. Its parsed value is identical to the previous one-line output in a project and at a workspace root. cli-task-flow and cli-json-output: 23 pass; workspace-list, which also reads task flow: pass; check:types and check . clean.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Every --json output of Backlog 2.0 now prints schemaVersion 2, from one exported constant, JSON_SCHEMA_VERSION in src/formatters/json-output.ts. All eleven envelope builders there, workspace list and task flow use it; workspace roots, view commands at a workspace root and task list --watch reuse those builders. task flow --json now prints through printJson like the other commands, so it is pretty-printed as documented; its fields are unchanged. The JSON contract tests that pinned 1 now pin 2; they fail on the unchanged source and pass with the change. CLI-INSTRUCTIONS.md, where the JSON contract is documented, shows 2 in the envelope table (now including task flow and workspace list), states the new-version rule and the search score note for version 2, and gains "JSON changes since version 1", built by running v1.57.4 and the current source on one fixture: project removed from tasks and drafts, isReady limited to the first status, document labels in place of type and tags, the ordinary-file shape in search, the workspace meaning of project, and the added fields. No other field changed. Verified with a run of all fifteen --json commands plus the first --watch snapshot in a project and at a workspace root, check:types, Biome, focused tests and the full suite.
<!-- SECTION:FINAL_SUMMARY:END -->

## Questions & answers

<!-- SECTION:QUESTIONS:BEGIN -->
### Q1

Asked 2026-12-16T00:19:49Z by @claude

> AC #2 names the shipped guides, but no shipped guide (src/guidelines) mentions schemaVersion or the JSON fields, in v1.57.4 or now; the JSON contract is documented only in CLI-INSTRUCTIONS.md, which now shows 2 and lists the changes. Is CLI-INSTRUCTIONS.md enough, or should the agent and human guides gain a schemaVersion mention too? Changing them is an agent-guide change and would repeat the change list in a second place.

Answered 2026-12-16T00:22:48Z by @coordinator

> CLI-INSTRUCTIONS.md is enough. It is the one place where the JSON contract is documented, README links it as the CLI reference, and the 1.x version rule lived there too. The maintainer approved "every --json output prints 2, and the docs list what changed since 1". AC #2 named the shipped guides by mistake in the scoping; it now names CLI-INSTRUCTIONS.md.
<!-- SECTION:QUESTIONS:END -->
