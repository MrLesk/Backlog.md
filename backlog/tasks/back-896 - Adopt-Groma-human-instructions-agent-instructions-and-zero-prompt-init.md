---
id: BACK-896
title: Adopt Groma human instructions, agent-instructions, and zero-prompt init
status: Done
assignee:
  - '@antigravity'
created_date: '2026-12-08T17:56:55Z'
updated_date: '2026-12-08T18:44:18Z'
labels: []
dependencies: []
references:
  - src/commands/instructions.ts
  - src/agent-instructions.ts
  - src/core/init.ts
  - src/cli.ts
  - src/web/components/InitializationScreen.tsx
modified_files:
  - src/web/i18n/locales/en.ts
  - src/web/i18n/locales/es.ts
  - src/web/i18n/locales/fr.ts
  - src/web/i18n/locales/de.ts
  - src/web/i18n/locales/pt-BR.ts
  - src/web/i18n/locales/it.ts
  - src/web/i18n/locales/ja.ts
  - src/web/i18n/locales/zh-CN.ts
  - src/web/i18n/locales/ko.ts
  - src/test/agent-instructions.test.ts
  - src/test/cli-guidance.test.ts
  - src/test/cli-root-entry.test.ts
  - src/test/cli-init-create.test.ts
  - src/test/web-initialization-cursor.test.tsx
  - src/test/server-init.test.ts
priority: high
type: feature
ordinal: 476000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Init currently prompts across CLI and Web for AI integration modes, multiple vendor instruction files, and a Claude subagent template while bundling 1,100 lines of unused legacy agent markdown, and backlog instructions serves agent prompt blocks instead of human guides. Coding agents now read AGENTS.md natively (with Claude Code prioritizing CLAUDE.md when present), so Backlog 2.0 can match Groma with human instructions, agent-instructions, and zero-prompt init detection.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 backlog instructions [guide] opens shipped human guides (overview, authoring) in the terminal viewer on TTY or prints plain Markdown with --plain or non-TTY stdout
- [x] #2 backlog agent-instructions [guide] prints the agent overview and guide table by default (or workspace overview in a workspace) and prints named agent guides (overview, task-creation, task-execution, task-finalization, init-required)
- [x] #3 CLI init and Web InitializationScreen ask zero AI integration questions, remove backlog agents and --integration-mode/--agent-instructions/--install-claude-agent, and automatically write or update the backlog agent-instructions block in AGENTS.md plus CLAUDE.md when CLAUDE.md already exists
- [x] #4 Unused legacy agent-guidelines.md, project-manager-backlog.md, installClaudeAgent, ensureMcpGuidelines, README_GUIDELINES, and agent-selection.ts are removed, and typecheck, Biome, and CLI/Web init tests pass
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Add shipped human guides (overview, authoring) for backlog instructions [guide] and register backlog agent-instructions [guide] for agent workflow guides.
2. Simplify agent-instructions.ts and init.ts to auto-detect AGENTS.md and CLAUDE.md with zero prompts, dropping agent-guidelines.md, project-manager-backlog.md, mcp/ guidelines, mcp-client-setup.ts, agent-selection.ts, installClaudeAgent, and backlog agents.
3. Update CLI init, config wizard, Web InitializationScreen, server handleInitialize, CLI-INSTRUCTIONS.md, AGENTS.md, and README.md.
4. Update init/guidance tests and verify typecheck, Biome, and test suite.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Added shipped human guides (overview, authoring) for backlog instructions [guide] and dedicated backlog agent-instructions [guide] for agent workflow guides. Simplified CLI init and Web InitializationScreen to zero AI prompts with automatic AGENTS.md + existing-CLAUDE.md detection, pruned obsolete init.* i18n keys across all 9 locales, updated EmptyProjectBanner onboarding prompt, and removed backlog agents, installClaudeAgent, agent-selection.ts, agent-guidelines.md, and project-manager-backlog.md. Applied codehygiene refactor extracting mergeGuidelineBlock in src/agent-instructions.ts.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Split guidance into human guides under backlog instructions [guide] (scrollable viewer on TTY, plain Markdown on --plain/piped) and agent workflow guides under backlog agent-instructions [guide]. Simplified CLI and Web init to zero AI integration prompts that always write/update AGENTS.md and also update CLAUDE.md when CLAUDE.md exists, and removed legacy agent templates, flags, and backlog agents. Verified with CLI guidance, init, i18n parity, and Web InitializationScreen DOM tests.
<!-- SECTION:FINAL_SUMMARY:END -->
