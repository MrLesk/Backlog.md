---
id: BACK-36
title: 'CLI: Prompt for project name in init'
status: Done
assignee:
  - '@codex'
created_date: '2025-06-10'
updated_date: '2025-06-10'
labels: []
dependencies: []
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Allow `backlog init` to run without specifying a project name. When omitted, the CLI should prompt for the name before proceeding.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 `backlog init` works without project name parameter
- [x] #2 When project name is missing, CLI prompts for it before initialization
- [x] #3 Task committed to repository
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
- Updated `src/cli.ts` to accept optional project name and prompt when omitted.
- Added integration test covering prompt behavior in `src/test/cli.test.ts`.
<!-- SECTION:NOTES:END -->
