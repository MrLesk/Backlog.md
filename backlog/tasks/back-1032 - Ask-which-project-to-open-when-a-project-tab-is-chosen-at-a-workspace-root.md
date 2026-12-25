---
id: BACK-1032
title: Ask which project to open when a project tab is chosen at a workspace root
status: Done
assignee:
  - '@claude'
created_date: '2026-12-15T22:23:17Z'
updated_date: '2026-12-16T00:22:18Z'
field_updated_at:
  status: '2026-12-16T00:04:33.485Z'
  assignee: '2026-12-15T23:38:19.807Z'
  content: '2026-12-16T00:22:18.381Z'
labels: []
dependencies: []
references:
  - src/ui/app-shell.ts
  - src/ui/views/overview-view.ts
modified_files:
  - src/test/tui-app-shell.test.ts
  - src/ui/app-shell.ts
  - src/ui/views/overview-view.ts
  - README.md
  - src/test/tui-workspace-records-pty.test.ts
  - src/ui/statistics-tui.ts
type: enhancement
ordinal: 611000
workflow_history:
  - at: '2026-12-15T22:23:18Z'
    status: To Do
  - at: '2026-12-15T23:38:19Z'
    from: To Do
    status: In Progress
  - at: '2026-12-16T00:04:33Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3, 4, 5], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
At a workspace root the terminal UI opens Overview at workspace scope. Pressing Tab, 2 to 7 or 9, or drilling from workspace Stats, silently switches to the first child project, so a person can edit that project's settings or tasks while believing they are at the workspace. The CLI and the browser never guess a project. This revisits BACK-889's Tab-into-Kanban: the existing Switch Project list now asks first.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 At a workspace root with no project chosen, choosing Kanban, Tasks, Milestones, Drafts, Docs, ADRs or Settings by key, Tab, click or command palette opens the Switch Project list.
- [x] #2 Choosing a project, or the workspace root, in that list opens the requested tab for it and the top bar names it.
- [x] #3 Esc in that list leaves the current tab and the workspace scope unchanged.
- [x] #4 Workspace Statistics drill-downs into Tasks, Drafts or Decisions ask for the project the same way.
- [x] #5 The workspace Overview footer and the README no longer say Tab or 2 opens Kanban directly.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. In src/ui/app-shell.ts replace the first-project guess (ensureWorkspaceProject) with one rule: needsProjectChoice(tab) is true at a workspace scope with no project for every tab except Overview and Statistics (WORKSPACE_SCOPE_TABS).
2. Split openProjectSwitcherModal into pickProjectFromSwitcher (shows the existing Switch Project list, returns the chosen ID, "__projects__" for Projects Home, or null for Esc) and the direct switcher open. chooseWorkspaceProject asks with that list and switches to the chosen project, leaving the tab to the caller; Projects Home opens the workspace Overview tab.
3. switchToTab checks needsProjectChoice before mounting, so number keys, Tab, top-bar clicks and the command palette share it; it awaits only when it asks, so key bursts keep working. handleNavigate checks the same rule before it applies task filters (workspace Statistics drill-downs), then opens the requested tab with its filters.
4. Startup with a project-only initial tab and no project opens Overview instead of guessing (no screen yet to ask on).
5. Workspace Overview footer: [Tab]Kanban becomes [Tab]Next Tab. README: describe that project tabs ask which project to open.
6. Statistics project grid: ignore Enter while a shell overlay is open, so the Enter that closes the list cannot also open a grid row.
7. Tests: new describe block in src/test/tui-app-shell.test.ts; update the PTY test in src/test/tui-workspace-records-pty.test.ts that pinned Tab-into-Kanban.
8. Checks: check:types, check ., focused tests, PTY and interactive TUI tests, full test, codehygiene.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Replaced the first-project guess (ensureWorkspaceProject) in src/ui/app-shell.ts with one rule, needsProjectChoice: at a workspace scope with no project, every tab except Overview and Statistics first opens the existing Switch Project list (chooseWorkspaceProject -> pickProjectFromSwitcher). switchToTab checks it for number keys, Tab, top-bar clicks and the command palette; handleNavigate checks it before applying task filters, for workspace Statistics drill-downs. Choosing a project or the workspace root opens the requested tab with its filters; Esc or Projects Home keeps the current tab and scope.
Startup with a project tab and no project now opens the workspace Overview instead of guessing (only reachable when a named project is broken).
The direct Switch Project list (top-bar label, palette) keeps its existing destination rule.
switchToTab awaits only when it asks: an always-await broke two Shift+Tab presses in one burst (caught by the existing PTY test).
Workspace Overview footer says [Tab]Next Tab; README describes the project question.

Verification: new describe block "Project tabs at a workspace root ask which project to open" in src/test/tui-app-shell.test.ts (3 tests, all fail on the old code): number key, Tab, top-bar click and command palette open the list and Esc keeps Overview; choosing Shop Web from 2 opens its Kanban and choosing the root from 9 opens the root Settings, each named in the top bar; a workspace Statistics Waiting drill-down asks, Esc keeps Statistics, choosing Shop Web opens its Tasks filtered to needs feedback. Updated PTY test in src/test/tui-workspace-records-pty.test.ts (Tab, then choose shop-fe, lands on Shop Storefront (shop-fe) - Kanban). bun run check:types, bun run check ., the PTY and interactive TUI tests and the full suite pass, apart from the three known update-nix failures from local Node v24.

Review round: choosing "Projects Home (Workspace Overview)" in the Switch Project list now opens the workspace Overview tab however the list was opened (pickProjectFromSwitcher always returns "__projects__"; chooseWorkspaceProject opens Overview for it). Esc still keeps the current tab. Removed the dead scope half of the docs/decisions check in mountTab, since needsProjectChoice already guarantees a project there. The PTY test comment says why it matches "Switch".
The new test (workspace Statistics, press 2, Enter on Projects Home) also exposed a leak: blessed delivers one Enter as "enter" then "return"; "enter" closes the list, focus returns to the Statistics project grid, and the grid opened a project on "return", racing the Overview mount. The grid row handler in src/ui/statistics-tui.ts (bindSingleSelectRow) now skips rows while a shell overlay is open, like the scoped key binder does for the tab's other keys. The test fails without either fix.
Rebased onto origin/main 843544cd. Checks: check:types, check ., tui-app-shell and tui-statistics tests (36 pass), workspace PTY test (3 pass), scripts/run-tui-interactive-tests.sh (12 pass; the editor handoff test timed out once under load and passed alone), codehygiene clean.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
At a workspace root the terminal UI no longer guesses the first child project. Kanban, Tasks, Milestones, Drafts, Docs, ADRs and Settings, opened by number key, Tab, click, command palette or a workspace Statistics drill-down, first show the existing Switch Project list; the chosen project or the workspace root opens on the requested tab (with any drill-down filters) and the top bar names it. Esc keeps the current tab and the workspace; Projects Home opens the workspace Overview tab. One rule, needsProjectChoice in src/ui/app-shell.ts, decides this for switchToTab and handleNavigate; startup with a project tab and no project opens the workspace Overview. The Statistics project grid ignores Enter while a shell popup is open, so the Enter that closes the list cannot also open a grid row. The workspace Overview footer now says [Tab]Next Tab and the README describes the question. Tests: four new shell tests that fail on the old code and the updated workspace PTY test. Unchanged on purpose: choosing a project in the list opened directly (top-bar project name or palette) from the workspace Overview still lands on that project's Kanban.
<!-- SECTION:FINAL_SUMMARY:END -->
