---
id: BACK-1032
title: Ask which project to open when a project tab is chosen at a workspace root
status: To Do
assignee: []
created_date: '2026-12-15T22:23:17Z'
labels: []
dependencies: []
references:
  - src/ui/app-shell.ts
  - src/ui/views/overview-view.ts
type: enhancement
ordinal: 611000
workflow_history:
  - at: '2026-12-15T22:23:18Z'
    status: To Do
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
At a workspace root the terminal UI opens Overview at workspace scope. Pressing Tab, 2 to 7 or 9, or drilling from workspace Stats, silently switches to the first child project, so a person can edit that project's settings or tasks while believing they are at the workspace. The CLI and the browser never guess a project. This revisits BACK-889's Tab-into-Kanban: the existing Switch Project list now asks first.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 At a workspace root with no project chosen, choosing Kanban, Tasks, Milestones, Drafts, Docs, ADRs or Settings by key, Tab, click or command palette opens the Switch Project list.
- [ ] #2 Choosing a project, or the workspace root, in that list opens the requested tab for it and the top bar names it.
- [ ] #3 Esc in that list leaves the current tab and the workspace scope unchanged.
- [ ] #4 Workspace Statistics drill-downs into Tasks, Drafts or Decisions ask for the project the same way.
- [ ] #5 The workspace Overview footer and the README no longer say Tab or 2 opens Kanban directly.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 bun run check:types passes when TypeScript touched
- [ ] #2 bun run check . passes when formatting/linting touched
- [ ] #3 bun test (or scoped test) passes
<!-- DOD:END -->
