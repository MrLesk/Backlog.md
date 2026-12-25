---
id: BACK-955
title: Distinguish task answers from project decisions in Backlog guidance
status: Done
assignee:
  - '@codex'
created_date: '2026-12-12T23:24:08Z'
updated_date: '2026-12-12T23:30:47Z'
labels: []
dependencies: []
references:
  - src/guidelines/cli-agent-nudge.md
  - src/guidelines/cli-instructions/overview.md
  - src/cli.ts
modified_files:
  - src/guidelines/cli-agent-nudge.md
  - src/guidelines/cli-instructions/overview.md
  - src/guidelines/cli-instructions/workspace.md
  - src/guidelines/cli-instructions/task-creation.md
  - src/guidelines/cli-instructions/task-execution.md
  - src/guidelines/cli-instructions/task-finalization.md
  - src/guidelines/cli-instructions/records.md
  - src/guidelines/cli-instructions/index.ts
  - src/guidelines/human-instructions/overview.md
  - src/guidelines/human-instructions/authoring.md
  - src/cli.ts
  - CLI-INSTRUCTIONS.md
  - src/test/agent-instructions.test.ts
  - src/test/cli-init-create.test.ts
type: docs
ordinal: 535000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Agents see commands for docs and decisions but little guidance on when to use them. A choice for a single task belongs in its Questions and Answers. Readers need to know where to preserve reusable guidance and which choices govern future work.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The generated nudge is a short feature index with pointers to agent instructions and CLI help. Project and workspace guides explain task Q&A, reusable docs and project decisions and respect the chosen system for each.
- [x] #2 Task and record guides explain how to find, update and link relevant records, when an answer can become a project proposal and who approves it.
- [x] #3 CLI help and human instructions illustrate the same distinction and avoid presenting proposals as accepted choices.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
- [x] #4 Review compiled help and guides, then exercise the documented task, document and decision commands in an isolated project.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Keep the generated nudge short and explain where to record task choices, reusable guidance and project rules in project and workspace instructions. Respect a separate system for either docs or decisions.
2. Use a single export example across the task guides, records guide, human instructions and CLI help. Show task Q&A, linking, and the difference between a proposal and human approval.
3. Exercise the compiled CLI in temporary projects, check the installed nudge and workspace output, run focused tests and review the diff before pushing.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Keep the installed nudge as an index only. Put record selection, alternative systems, approval and examples in the on-demand guides.

Verified the compiled help, project guides, workspace guide and commands with a custom project prefix. In isolated projects, a task question and answer created zero decisions. Promoting a second answer that applied to all exports produced one linked proposal, including on repeat. Documentation IDs, paths and external URLs linked correctly. The generated index refreshed both agent files once and preserved existing content.

Type checking, Biome and the build passed. The focused run passed 187 tests across nine files. Rechecked the affected tests after shortening the nudge and correcting the documentation search example. Code hygiene reported no findings in the changed lines.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Kept the generated nudge to a feature index and two command pointers. The guides and CLI help distinguish task Questions and Answers, reusable docs and project decisions. Agents can propose project choices, respect existing record systems and link to the original. Approval stays with the user or maintainers. Verified the compiled examples and the focused test suite.
<!-- SECTION:FINAL_SUMMARY:END -->
