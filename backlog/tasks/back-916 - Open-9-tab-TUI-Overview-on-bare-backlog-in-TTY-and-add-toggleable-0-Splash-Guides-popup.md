---
id: BACK-916
title: >-
  Open 9-tab TUI Overview on bare backlog in TTY and add toggleable 0 Splash &
  Guides popup
status: Done
assignee:
  - '@antigravity'
created_date: '2026-12-10T07:24:25Z'
updated_date: '2026-12-10T07:32:35Z'
labels: []
dependencies: []
references:
  - src/cli.ts
  - src/ui/root-entry.ts
  - src/ui/views/view-types.ts
  - src/ui/views/overview-view.ts
  - src/ui/app-shell.ts
  - src/ui/components/help-popup.ts
  - src/test/cli-root-entry.test.ts
  - src/test/tui-app-shell.test.ts
  - src/ui/components/splash-popup.ts
modified_files:
  - src/ui/root-entry.ts
  - src/ui/components/splash-popup.ts
  - src/ui/views/view-types.ts
  - src/ui/views/overview-view.ts
  - src/ui/components/help-popup.ts
  - src/ui/app-shell.ts
  - src/cli.ts
  - src/test/cli-root-entry.test.ts
  - src/test/tui-app-shell.test.ts
priority: high
type: feature
ordinal: 496000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Running bare backlog in an interactive terminal currently prints a static splash screen and exits instead of opening the Backlog 2.0 Overview homepage, while the TUI lacks an in-app way to view the splash screen and shipped human/agent CLI guides. Route bare backlog in an interactive TTY on initialized projects and workspaces to the 9-tab TUI Overview tab while keeping the text splash screen for --plain, non-TTY environments, and uninitialized directories, and add a toggleable Splash & Guides popup (0 key and [0 Intro & Guides] button in Overview, plus empty-project welcome preview).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Running bare backlog in an interactive TTY inside an initialized project or workspace opens the 9-tab TUI on [1 Overview], while backlog --plain, non-TTY runs, and uninitialized directories print the text splash screen
- [x] #2 Pressing 0 (when navigation is not blocked), selecting Intro in Command Palette, or clicking [0 Intro & Guides] in Overview opens a Splash & Guides popup with the Backlog.md ASCII logo, version, Quick Start CLI commands, and shipped human/agent guides, and pressing 0, Esc, q, or clicking Close/outside dismisses it
- [x] #3 When a project or workspace has no active items selected on [1 Overview], the Preview pane automatically displays the Backlog.md welcome splash and quick-start CLI instructions
- [x] #4 Unit, headless TUI, and PTY tests cover bare backlog TTY vs --plain/non-TTY routing, the 0 Splash & Guides popup toggle and tab switching, and empty-project Overview welcome rendering
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Export LOGO_LINES from src/ui/root-entry.ts and add bare backlog / backlog --plain entries to formatRootEntry while preserving all existing plain-text splash contracts.
2. Create src/ui/components/splash-popup.ts providing openSplashPopup (width-aware Backlog.md ASCII logo + version banner, clickable and keyboard-navigable Quick Start, Overview Guide, Authoring, and Agent Guides tabs rendered in MarkdownView, dismissible via 0, Esc, q, Close badge, or backdrop click) and buildOverviewWelcomeMarkdown for empty-project Overview previews.
3. Add onOpenSplash to ShellTabContext (src/ui/views/view-types.ts), wire [0 Intro & Guides] action pills and automatic empty-project welcome preview into Single-Project and Workspace Overview (src/ui/views/overview-view.ts), bind 0 / Alt+0 and Command Palette Intro entry in AppShell (src/ui/app-shell.ts), and document 0 in help-popup.ts.
4. Update bare root handling in src/cli.ts so interactive TTY runs inside an initialized project or workspace open the 9-tab TUI on [1 Overview], while --plain, non-TTY runs, and uninitialized directories print printRootEntry.
5. Add regression tests in src/test/cli-root-entry.test.ts and src/test/tui-app-shell.test.ts and verify check:types, Biome, codehygiene, CLI build, and TUI test suites.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Added synchronous onClose focus restore in openSplashPopup so buffered keys right after 0 close are handled immediately. Verified check:types (0 errors in 675 files), Biome check (0 issues in 511 files), codehygiene (0 squiggles), CLI build, and 35+ passing CLI/PTY/TUI tests.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Routed bare backlog in interactive TTYs on initialized projects and workspaces to the 9-tab TUI Overview tab while keeping printRootEntry for --plain, non-TTY runs, and uninitialized directories. Added src/ui/components/splash-popup.ts with the Backlog.md ASCII logo, version banner, Quick Start CLI reference, and shipped human/agent Markdown guides, toggleable via 0 / Alt+0, Command Palette, and [0 Intro & Guides] in Overview, plus automatic empty-project welcome preview in Overview.
<!-- SECTION:FINAL_SUMMARY:END -->
