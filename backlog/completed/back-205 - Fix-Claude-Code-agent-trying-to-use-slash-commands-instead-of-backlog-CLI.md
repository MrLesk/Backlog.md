---
id: BACK-205
title: Fix Claude Code agent trying to use slash commands instead of backlog CLI
status: Done
assignee:
  - '@claude'
created_date: '2025-07-25'
updated_date: '2025-07-25'
labels:
  - bug
  - agent
dependencies: []
priority: high
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The project-manager-backlog agent is attempting to use slash commands like '/create-task' which don't exist in the backlog system. The agent should be using proper backlog CLI commands like 'backlog task create' as documented in the agent file.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Agent correctly uses 'backlog task create' command
- [x] #2 Agent no longer attempts to use slash commands
- [x] #3 Claude Code properly invokes backlog CLI commands instead of non-existent slash commands
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Analyze the agent file to understand why slash commands are being used
2. Add explicit warnings and examples to prevent slash command usage
3. Provide concrete CLI command examples
4. Test the updated agent behavior
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Updated the project-manager-backlog.md agent file to be more explicit about NOT using slash commands. Added clear warnings, concrete examples of correct CLI usage, and a specific example showing what NOT to do. The agent now clearly states 'NEVER use slash commands' and provides the exact format for backlog CLI commands.
<!-- SECTION:NOTES:END -->
