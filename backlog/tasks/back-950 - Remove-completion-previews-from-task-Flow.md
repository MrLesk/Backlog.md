---
id: BACK-950
title: Remove completion previews from task Flow
status: Done
assignee:
  - '@codex'
created_date: '2026-12-12T22:00:02Z'
updated_date: '2026-12-12T22:04:27Z'
labels: []
dependencies: []
references:
  - src/core/task-flow.ts
  - src/web/components/TaskFlowView.tsx
  - src/ui/components/task-flow.ts
modified_files:
  - src/test/cli-task-flow.test.ts
  - src/test/workspace-list.test.ts
  - src/test/tui-app-shell.test.ts
  - src/test/web-tasks-page.test.tsx
  - src/core/task-flow.ts
  - src/commands/task-flow.ts
  - src/formatters/task-flow.ts
  - src/cli.ts
  - src/ui/components/task-flow.ts
  - src/ui/components/help-popup.ts
  - src/web/components/TaskFlowView.tsx
  - src/web/i18n/locales/en.ts
  - src/web/i18n/locales/de.ts
  - src/web/i18n/locales/es.ts
  - src/web/i18n/locales/fr.ts
  - src/web/i18n/locales/it.ts
  - src/web/i18n/locales/ja.ts
  - src/web/i18n/locales/ko.ts
  - src/web/i18n/locales/pt-BR.ts
  - src/web/i18n/locales/zh-CN.ts
  - README.md
  - src/guidelines/cli-instructions/task-execution.md
  - src/guidelines/cli-instructions/workspace.md
  - src/guidelines/human-instructions/authoring.md
type: enhancement
ordinal: 530000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Flow should answer what can start and what blocks it. Simulated completion duplicates what the dependency paths already explain.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Flow shows real task state in browser and terminal. No completion preview or undo controls or shortcuts remain.
- [x] #2 CLI, JSON and shared calculation no longer accept or return preview state. Shipped guidance and all locales agree.
- [x] #3 Preserve filtering, recommendations, paths, joins, blocker and detail navigation, live status updates and project identity. Review the remaining controls for low user value.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
- [x] #4 Verify the shared playground and run relevant CLI, TUI and browser checks.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Remove simulated completion from the shared calculation, CLI and JSON. Keep the existing rules for prerequisites and recommendations.
2. Remove preview controls and state from browser and terminal. Update help, agent guidance, translations and tests to cover actual progress.
3. Check project and milestone Flow against Orbit and review controls for decisions they help users make.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Verified the CLI flag was accepted before removal and rejected after. The project JSON now omits previewed. Compared Storefront dependency steps and the recommendation before and after the change. Checked the compiled CLI help, authoring, workspace and task execution guides.

Type checks, Biome, the build, 55 CLI and terminal tests, 91 browser tests and 11 interactive terminal tests passed. Checked all eight Orbit project sections, milestone filtering, Show blocker and opening and closing a linked task. Verified that the former preview keys do nothing in terminal Flow.

Review only. Single-task project charts repeat the same title. Ready removes the whole chain. Tied tasks receive an unexplained recommendation based on list order. The terminal repeats the count for a single direct unlock. Left those behaviors unchanged.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Flow now uses only recorded task progress. Removed completion previews from the browser, terminal, CLI, JSON and instructions. Verified real prerequisites, milestone filtering and cross-project identity with focused tests and the Orbit playground. Scripts using the experimental --preview-done option or previewed field must drop them.
<!-- SECTION:FINAL_SUMMARY:END -->
