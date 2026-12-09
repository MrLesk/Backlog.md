---
id: BACK-911
title: >-
  Modernize TUI on neo-neo-bblessed 2.0 with unified 9-tab navigation, full
  mouse support, adaptive brand theme, and dead-code cleanup
status: Done
assignee:
  - '@antigravity'
created_date: '2026-12-09T20:53:28Z'
updated_date: '2026-12-09T21:52:06Z'
labels: []
dependencies: []
references:
  - terminal-widgets
  - src/ui/tui.ts
  - src/ui/unified-view.ts
  - src/ui/board.ts
  - src/ui/task-viewer-with-search.ts
  - src/ui/statistics-tui.ts
modified_files:
  - package.json
  - patches/neo-neo-bblessed@1.0.11.patch
  - src/types/neo-neo-bblessed.d.ts
  - bun.lock
  - src/ui/view-switcher.ts
  - src/test/view-switcher.test.ts
  - src/commands/overview.ts
  - src/ui/overview-tui.ts
  - src/test/checklist.test.ts
  - src/ui/checklist.ts
  - src/ui/heading.ts
  - src/ui/code-path.ts
  - src/ui/markdown-document.ts
  - src/ui/task-row-prefix.ts
  - src/ui/footer-content.ts
  - src/ui/task-lifecycle.ts
  - src/utils/clipboard.ts
  - src/ui/theme.ts
  - src/ui/tui.ts
  - src/ui/loading.ts
  - src/ui/components/generic-list.ts
  - src/ui/components/filter-popup.ts
  - src/ui/components/confirm-popup.ts
  - src/ui/components/help-popup.ts
  - src/ui/components/task-questions.ts
  - src/ui/components/question-decision.ts
  - src/ui/components/filter-header.ts
  - src/ui/components/task-composer.ts
  - src/ui/components/top-nav.ts
  - src/ui/components/action-bar.ts
  - src/ui/components/text-prompt-popup.ts
  - src/ui/views/view-types.ts
  - src/ui/views/overview-view.ts
  - src/ui/views/milestones-view.ts
  - src/ui/views/drafts-view.ts
  - src/ui/views/docs-view.ts
  - src/ui/views/decisions-view.ts
  - src/ui/views/settings-view.ts
  - src/ui/statistics-tui.ts
  - src/ui/board.ts
  - src/ui/task-viewer-with-search.ts
  - src/ui/app-shell.ts
  - src/ui/unified-view.ts
  - src/ui/superproject-session.ts
  - src/ui/superproject-overview-tui.ts
  - src/ui/superproject-tui.ts
  - src/cli.ts
  - src/commands/statistics.ts
  - src/test/board-hide-empty-columns.test.ts
  - src/test/board-popup-sync.test.ts
  - src/test/board-tui-move.test.ts
  - src/test/generic-list-selection.test.ts
  - src/test/tui-edit-session.test.ts
  - src/test/tui-input-lifecycle.test.ts
  - src/test/tui-statistics.test.ts
  - src/test/tui-task-viewer-focus.test.ts
  - src/test/tui-vim-boundary-navigation.test.ts
  - src/test/tui-app-shell.test.ts
  - src/test/tui-workspace-records-pty.test.ts
  - src/test/tui-task-composer.test.ts
priority: high
type: feature
ordinal: 491000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Backlog TUI currently relies on a 4,385-line patch and 386-line type shim over neo-neo-bblessed 1.0.11, tears down and respawns separate Screen instances across disconnected views, lacks interactive TUI views for Milestones, Decisions, and Settings, leaves dead helpers and duplicated filter/editor/popup logic in src/ui, and ignores mouse clicks on navigation and footer actions. Upgrading to neo-neo-bblessed 2.0.0 lets us delete legacy shims and dead code while unifying the TUI into one single-screen 9-tab application with terminal-adaptive Backlog teal theming and complete mouse + keyboard parity.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Backlog upgrades to neo-neo-bblessed 2.0.0 and removes patches/neo-neo-bblessed@1.0.11.patch, src/types/neo-neo-bblessed.d.ts, view-switcher, legacy overview-tui, and unused TUI helpers
- [x] #2 A persistent single-screen 9-tab top navigation bar switches via Tab, Shift+Tab, shortcuts, CommandPalette (Ctrl+P), and mouse clicks across Overview, Kanban, Tasks, Milestones, Drafts, Docs, Decisions, Statistics, and Settings
- [x] #3 Terminal-adaptive theme pairs Backlog teal accents (#00C0C9 dark, #00717A/#008A93 light, ANSI and NO_COLOR fallbacks) with native default canvas backgrounds and rounded borders
- [x] #4 Mouse interaction works across top tabs, workspace project switcher, clickable footer action bar, detail header action pills, Kanban columns/cards/move targets, filter pickers, translucent modal backdrops, and Settings controls
- [x] #5 Typecheck, Biome check, single-binary build, codehygiene, and unit/PTY TUI tests pass
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Upgrade package.json to neo-neo-bblessed 2.0.0, delete patches/neo-neo-bblessed@1.0.11.patch and src/types/neo-neo-bblessed.d.ts, and run bun install.
2. Delete dead TUI modules and unused exports (view-switcher, legacy overview-tui/commands/overview, promptText, withLoadingScreen, createHeading/addHeadingWithSpacing, dead checklist regex parsers, dead GenericList inline search and genericMultiSelect) and deduplicate editor handoff notices, filter pickers, and popup chrome.
3. Create terminal-theme-adaptive Backlog brand palette (src/ui/theme.ts), persistent 9-tab TopNav (src/ui/components/top-nav.ts), and coordinate hit-tested clickable ActionBar (src/ui/components/action-bar.ts).
4. Build interactive Overview, Milestones, Drafts, Docs (MarkdownView), Decisions (MarkdownView), and Settings (config-schema) views with full mouse and keyboard parity.
5. Wire single-screen BacklogTuiShell (src/ui/app-shell.ts) across Kanban, Tasks, Statistics, workspace sessions, CommandPalette (Ctrl+P), and CLI entry points while keeping standalone component APIs compatible with existing unit/PTY tests.
6. Verify check:types, Biome check, build, unit/PTY tests, and codehygiene, then finalize BACK-911 and commit/push on main.
<!-- SECTION:PLAN:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Upgraded Backlog.md TUI to neo-neo-bblessed 2.0.0 and removed 5,000+ lines of legacy debt (patches/neo-neo-bblessed@1.0.11.patch, src/types/neo-neo-bblessed.d.ts, src/ui/view-switcher.ts, src/ui/overview-tui.ts, src/commands/overview.ts, multi-screen respawn loops, and unused TUI helpers in tui.ts, loading.ts, checklist.ts, heading.ts, and generic-list.ts). Built a persistent single-screen 9-tab TUI shell (src/ui/app-shell.ts and src/ui/components/top-nav.ts) spanning Overview, Kanban, Tasks, Milestones, Drafts, Docs, Decisions, Statistics, and Settings with Tab, Shift+Tab, Alt+1..9, Ctrl+P CommandPalette, and full mouse click navigation. Added a terminal-adaptive Backlog Teal brand theme (src/ui/theme.ts: #00C0C9 dark, #008A93/#00717A light, ANSI 16-color, and NO_COLOR fallbacks over native default backgrounds with rounded borders), coordinate hit-tested clickable ActionBar and inline header action strips (src/ui/components/action-bar.ts), 24-bit translucent modal backdrops with click-outside dismiss, and OSC 52 clipboard emission. Verified with bun run check:types (0 errors across 672 files), Biome check (0 errors/warnings across 59 touched files), codehygiene (0 squiggles), single-binary bun run build, and 206 passing unit and interactive PTY TUI tests.
<!-- SECTION:FINAL_SUMMARY:END -->
