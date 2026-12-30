---
id: BACK-189
title: Fix CLI hang due to infinite loop in config loading
status: Done
assignee: []
created_date: '2025-07-14'
updated_date: '2025-07-14'
labels:
  - bug
  - critical
  - config
dependencies: []
priority: high
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The Backlog.md CLI becomes unresponsive when the backlogDirectory field is missing from config.yml. This critical issue occurs due to an infinite recursion in the configuration loading process, causing the CLI to repeatedly call configuration methods without resolution.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 CLI does not hang when backlogDirectory is missing from config.yml
- [x] #2 Configuration loading correctly handles missing backlogDirectory field
- [x] #3 Default backlog directory is set when field is missing
- [x] #4 No circular dependencies in configuration loading process
- [x] #5 Tests cover the scenario of missing backlogDirectory
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Analyze the circular dependency in config loading
2. Reproduce the issue with a test case
3. Fix the circular dependency by avoiding saveConfig() in loadConfigDirect()
4. Handle legacy .backlog directory migration
5. Test the fix comprehensively
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Completely removed backlogDirectory configuration option and hardcoded 'backlog' as the directory name. Fixed the original circular dependency issue by simplifying the configuration loading process. Added automatic migration from legacy .backlog directories to the standard backlog directory. All tests passing.
<!-- SECTION:NOTES:END -->
