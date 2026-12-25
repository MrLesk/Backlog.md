---
id: BACK-949
title: Show task Flow across projects and milestones
status: Done
assignee:
  - '@codex'
created_date: '2026-12-12T21:22:05Z'
updated_date: '2026-12-12T21:43:30Z'
labels: []
dependencies: []
references:
  - src/utils/readiness.ts
  - src/core/task-detail.ts
  - src/web/components/TasksPage.tsx
  - src/ui/task-viewer-with-search.ts
modified_files:
  - src/core/task-detail.ts
  - src/utils/dependency-graph.ts
  - src/core/statistics.ts
  - src/core/task-flow.ts
  - src/core/workspace.ts
  - src/commands/task-flow.ts
  - src/cli.ts
  - src/test/cli-task-flow.test.ts
  - src/formatters/json-output.ts
  - src/web/lib/task-view.ts
  - src/web/lib/task-links.ts
  - src/server/index.ts
  - src/web/App.tsx
  - src/web/components/TaskToolbar.tsx
  - src/web/components/MilestonesPage.tsx
  - src/web/components/TaskFilterPanel.tsx
  - src/web/components/TasksPage.tsx
  - src/web/styles/source.css
  - src/web/lib/workspace-overview.ts
  - src/web/components/SuperprojectTasksView.tsx
  - src/web/lib/flow-layout.ts
  - src/web/i18n/locales/en.ts
  - src/web/i18n/locales/de.ts
  - src/web/i18n/locales/es.ts
  - src/web/i18n/locales/fr.ts
  - src/web/i18n/locales/it.ts
  - src/web/i18n/locales/ja.ts
  - src/web/i18n/locales/ko.ts
  - src/web/i18n/locales/pt-BR.ts
  - src/web/i18n/locales/zh-CN.ts
  - src/web/components/TaskFlowView.tsx
  - src/web/styles/task-flow.css
  - src/formatters/task-flow.ts
  - src/ui/components/task-flow.ts
  - src/ui/footer-content.ts
  - src/ui/components/help-popup.ts
  - src/ui/task-viewer-with-search.ts
  - src/ui/board.ts
  - src/test/tui-app-shell.test.ts
  - src/test/web-tasks-page.test.tsx
  - README.md
  - src/guidelines/cli-instructions/overview.md
  - src/guidelines/cli-instructions/task-execution.md
  - src/guidelines/cli-instructions/workspace.md
  - src/guidelines/human-instructions/authoring.md
  - src/test/workspace-list.test.ts
type: feature
ordinal: 529000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
People and agents need to see what can start together, which tasks wait for several prerequisites and which task opens the most work. Use the approved Flow layout next to List and Kanban. Reuse the readiness model in BACK-553 and BACK-671 and avoid scheduling or storing a second task order. BACK-882 covers phase history separately.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 A shared project graph and CLI return active and ready work, dependency depth, blockers, immediate unlocks, downstream counts and a deterministic recommendation. Only unique, resolved tasks can be previewed.
- [x] #2 Previewing eligible tasks in order changes no records. A join waits for every prerequisite. Cycles, missing, ambiguous and unfinished archived references do not imply readiness or finite steps.
- [x] #3 Milestone filtering keeps relevant outside blockers visible. IDs in different projects stay separate.
- [x] #4 The browser offers Flow next to List and Kanban, with milestone entry, selectable dependency paths, task details, preview and undo, live updates and a narrow layout.
- [x] #5 The terminal exposes Flow with filters, navigation and completion previews. Human and agent instructions show the combined workflow.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
- [x] #4 Check actual CLI, browser and terminal interactions on a project and nested checkout. Review the shared behavior and verify no preview writes.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Project a read-only graph from the same readiness snapshot used by task list. Scope each checkout independently, include prerequisites across filters, and rank ready work by configured priority, immediate unlocks, downstream reach and normal list order. Add backlog task flow with milestone, ordered preview and JSON output.
2. Add Flow to the browser layout and milestones. Use graph selection, links, local preview and undo. Validate in a nested project and a narrow browser.
3. Add a filtered interactive Flow view in the terminal, update guidance and verify the same dependency examples end to end.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Core and CLI work on Orbit Cloud and a standalone project. 45 focused tests passed for ordered preview, outside blockers, joins, ambiguous and archived tasks, readiness and statistics. Browser tabs, milestone links and terminal entry are in place. Testing selection, undo, updates and resizing.

Verified step ordering, two-parent joins, preview rejection and duplicate IDs across projects and milestones. In a standalone project the CLI and browser kept BACK-760.2 waiting until BACK-759 and BACK-760.1 were previewed. No browser write requests were sent. The shared playground still had 18 identical task files after preview and undo. Checked light and dark themes, a 390 px window, a live CLI edit, task panel navigation, nested project selection and terminal keyboard and mouse controls.

Both required reviews and the codehygiene review are complete. Regression checks cover stale terminal rows, outside-blocker shortcut targets and contested identities. The checkout reader retains contested IDs. An unresolved ID supplies no task fields or edges. Type checking, Biome, the build, focused CLI, workspace and browser tests and all 11 interactive terminal checks passed.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Added Flow to Tasks and milestones, with a plan per project, read-only completion previews, undo, and one shared dependency calculation. Run backlog task flow for text or JSON, or press V in Tasks or Kanban. Steps describe prerequisite order, with no dates or stored schedule. Verified live refresh, filtered selection and safe task identity in standalone and nested projects.
<!-- SECTION:FINAL_SUMMARY:END -->
