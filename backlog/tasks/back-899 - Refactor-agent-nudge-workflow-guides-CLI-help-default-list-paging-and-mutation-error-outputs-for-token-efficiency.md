---
id: BACK-899
title: >-
  Refactor agent nudge, workflow guides, CLI help, default list paging, and
  mutation/error outputs for token efficiency
status: Done
assignee:
  - '@antigravity'
created_date: '2026-12-08T20:41:28Z'
updated_date: '2026-12-08T21:40:35Z'
labels: []
dependencies: []
references:
  - commands
  - agent-instructions
  - src/formatters/task-plain-text.ts
  - src/commands/subproject-read.ts
modified_files:
  - src/guidelines/cli-agent-nudge.md
  - src/guidelines/cli-instructions/init-required.md
  - src/guidelines/cli-instructions/overview.md
  - src/guidelines/cli-instructions/workspace.md
  - src/guidelines/cli-instructions/task-creation.md
  - src/guidelines/cli-instructions/task-execution.md
  - src/guidelines/cli-instructions/task-finalization.md
  - src/guidelines/cli-instructions/records.md
  - src/guidelines/cli-instructions/index.ts
  - src/commands/instructions.ts
  - src/guidelines/human-instructions/overview.md
  - src/guidelines/human-instructions/authoring.md
  - src/ui/root-entry.ts
  - AGENTS.md
  - CLI-INSTRUCTIONS.md
  - README.md
  - src/commands/help-schema.ts
  - src/commands/workspace.ts
  - src/utils/list-window.ts
  - src/utils/task-path.ts
  - src/cli.ts
  - src/test/agent-instructions.test.ts
  - src/test/cli-init-create.test.ts
  - src/test/cli-guidance.test.ts
  - src/test/cli-plain-create-edit.test.ts
  - src/test/cli-list-window.test.ts
  - src/test/decision-supersession.test.ts
  - src/test/cli-decision-content.test.ts
  - src/test/cli-decision-status.test.ts
  - src/test/cli-doc-search.test.ts
  - src/test/cli-doc-archive.test.ts
  - src/test/cli-doc-restore-delete.test.ts
  - src/test/cli-decision-archive.test.ts
  - src/test/config-commands.test.ts
  - src/test/draft-create-consistency.test.ts
  - src/test/cli-init-no-git.test.ts
  - src/test/task-type-filtering.test.ts
  - src/test/cli-draft-edit.test.ts
  - src/test/cli-milestone-management.test.ts
  - src/test/cli-dependency.test.ts
  - src/test/cli-task-list.test.ts
  - src/test/cli-task-milestone.test.ts
  - src/test/cli-due-date.test.ts
  - src/test/cli-refs-docs.test.ts
  - src/test/cli-task-state.test.ts
  - src/test/cli-task-type.test.ts
  - src/test/cli-plain-output.test.ts
  - src/formatters/task-plain-text.ts
  - src/commands/subproject-read.ts
  - src/test/cli-auto-plain-non-tty.test.ts
  - src/test/cli-task-view-edit.test.ts
  - src/test/cli-dependency-graph.test.ts
  - src/test/cli-task-restore.test.ts
  - src/test/cli-released-id-draft-links.test.ts
  - src/test/cli-task-delete.test.ts
  - src/test/cli-edit-not-applied.test.ts
  - src/test/comments.test.ts
  - src/test/cli-final-summary.test.ts
  - src/test/cli-records-2-0.test.ts
priority: high
type: enhancement
ordinal: 479000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Agents and novice humans currently encounter duplicated MCP-era Input schema dumps in --help (up to 11 KB per command), an unconditional turn-1 <CRITICAL_INSTRUCTION> nudge that over-triggers on read-only questions, a 5.5 KB default agent-instructions overview packed with ADR and archive edge cases, unbounded plain list/search dumps (23+ KB), 7.5 KB full-body echoes on task create/edit --plain, and raw stack traces or non-TTY interactive traps. Refactoring all four surfaces around progressive disclosure and clear human-first CLI ergonomics cuts token overhead while making every command easier to understand.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The generated AGENTS.md/CLAUDE.md nudge removes <CRITICAL_INSTRUCTION> shouting and triggers conditionally when tracking, searching, planning, implementing, or finishing Backlog work
- [x] #2 backlog agent-instructions acts as a concise context-aware router (printing init-required when uninitialized, workspace routing in workspaces, and one clean guide table) backed by four focused on-demand guides: task-creation, task-execution, task-finalization, and records
- [x] #3 All backlog --help commands drop the duplicate Input schema/Required fields/Optional fields/Reads/Writes block, fill every blank command/subcommand/option description, group options on large commands, and render configured statuses/types/IDs inline
- [x] #4 Plain/non-TTY list and search commands default to a 50-item page window with the Next command footer when truncated, while --json remains unpaged unless --max-count or --skip is passed and --count still prints the full count
- [x] #5 task create, task edit, and draft edit always print compact confirmation lines rather than echoing the full task body, even when --plain is passed
- [x] #6 CLI errors avoid raw stack traces and misleading browser hints, draft view exits 1 when not found, and non-TTY calls to interactive-only paths (board export overwrite, bare config, overview) fail fast with actionable CLI guidance
- [x] #7 task view and draft view plain output use compact Markdown (# ID - Title, pipe-separated metadata, ## headings without divider bars), and doc/decision search drop redundant View: sub-lines while keeping [score ...]
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Rewrite src/guidelines/cli-agent-nudge.md (and refresh AGENTS.md) as a concise, non-shouting conditional progressive-disclosure nudge.
2. Refactor src/guidelines/cli-instructions/ into a lean context-aware overview/workspace/init-required router plus four focused guides (task-creation, task-execution, task-finalization, records), and align src/commands/instructions.ts, human guides, root-entry.ts, and CLI-INSTRUCTIONS.md while preserving concurrent BACK-898 statistics entries.
3. Replace the duplicate MCP-era Input schema renderer in src/commands/help-schema.ts and src/cli.ts with clean Commander descriptions, argument help, Commander 15 option groups on large commands, inline dynamic configured values, concise Notes, and real-status Examples.
4. Default non-JSON plain/text list and search windows to 50 items (when neither --max-count, --limit, nor --count is set) and make task create, task edit, and draft edit always emit compact confirmation lines.
5. Clean up reportCommandFailure stack trace leaks, draft view exitCode=1 on missing drafts, LOCAL_TASK_LOOKUP_HINT CLI guidance, dead reservedCommands logic, and non-TTY guards for board export, bare config, and overview.
6. Update affected CLI/guidance/window/create-edit tests, add regression tests for the new contracts, and verify check:types, biome check, codehygiene, and test suites.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Completed help-schema refactor across all CLI commands, added 50-item default plain list windowing, switched task/draft create and edit to compact confirmation lines, cleaned up error and non-TTY guards, flattened board export nesting flagged by codehygiene, and verified typecheck, Biome across 488 files, and 500+ CLI/guidance tests.

Switched formatTaskPlainText to compact Markdown (# ID - Title, pipe-separated metadata lines, ## section headings without ===/--- divider bars) and dropped redundant View: sub-lines from doc search and decision search (single-project and workspace) while preserving [score ...].
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Refactored Backlog.md's four human/agent CLI information surfaces for progressive disclosure and novice readability: (1) replaced the <CRITICAL_INSTRUCTION> AGENTS.md/CLAUDE.md block with a 388-byte conditional nudge (-66.5%); (2) turned backlog agent-instructions into a 2.1 KB context-aware router (init-required, workspace, project overview) with one clean 4-guide table (task-creation, task-execution, task-finalization, records); (3) replaced duplicated MCP-era Input schema dumps in --help (~50% reduction) with filled descriptions, Commander 15 option groups, inline configured statuses/priorities/types/IDs, concise Notes, and real-status Examples; (4) defaulted plain/non-TTY list and search commands to 50 items per page while keeping --json unpaged and honoring --limit/--count; (5) made task create, task edit, and draft edit always print compact confirmation lines; (6) switched task/draft view plain output to compact Markdown without ASCII divider bars and dropped redundant View: lines from doc/decision search while keeping [score ...]; and (7) removed raw Error stack dumps, fixed draft view exitCode=1 on missing drafts, updated LOCAL_TASK_LOOKUP_HINT to CLI commands, and added non-TTY fast-fail guards for board export overwrite, bare config, and overview.
<!-- SECTION:FINAL_SUMMARY:END -->
