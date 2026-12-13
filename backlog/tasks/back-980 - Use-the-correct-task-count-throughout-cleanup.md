---
id: BACK-980
title: Use the correct task count throughout cleanup
status: Done
assignee:
  - '@codex'
created_date: '2026-12-13T23:42:37Z'
updated_date: '2026-12-13T23:44:32Z'
field_updated_at:
  status: '2026-12-13T23:44:32.360Z'
  content: '2026-12-13T23:44:32.360Z'
labels: []
dependencies: []
references:
  - commands
  - core
  - src/cli.ts
  - src/core/backlog.ts
modified_files:
  - src/test/server-cleanup-endpoint.test.ts
  - src/core/backlog.ts
  - src/cli.ts
type: bug
ordinal: 559000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
With a single Done task, backlog cleanup says Found 1 tasks. The confirmation and the shared browser and command result make the same error.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The first count, archive prompt and result use task for one and tasks for more than one, including a skipped task. Preserve the actual counts, selection and confirmation behavior.
- [x] #2 Check single and multiple tasks in a disposable project and the existing cleanup tests.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Follow the counts from cleanup to the shared summary and check the existing skip case.
2. Use one task count formatter for the command prompts and the result sent to both clients.
3. Check one and multiple records, including a skipped one, with the interactive command, the server test and the repository checks.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
The existing skip case reproduced “0 of 1 tasks” before the fix. In two isolated boards I chose Any age, reviewed the one- and two-record prompts and confirmed each. The command reported 1 of 1 task and 2 of 2 tasks, and exactly those records went to completed. All 16 server tests, Bun and TypeScript checks, and Biome passed. Code Hygiene reported no findings in the changes.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Use the same singular or plural task count for cleanup, confirmation and the result shown in the CLI and browser.
<!-- SECTION:FINAL_SUMMARY:END -->
