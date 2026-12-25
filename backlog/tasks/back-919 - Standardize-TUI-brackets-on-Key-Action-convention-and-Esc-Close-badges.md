---
id: BACK-919
title: Standardize TUI brackets on [Key] Action convention and [Esc] Close badges
status: Done
assignee:
  - '@antigravity'
created_date: '2026-12-10T22:10:37Z'
updated_date: '2026-12-10T22:31:51Z'
labels: []
dependencies: []
references:
  - src/ui/components/filter-popup.ts
  - src/ui/task-viewer-with-search.ts
  - src/ui/components/confirm-popup.ts
  - src/ui/components/text-prompt-popup.ts
  - src/ui/components/action-bar.ts
  - src/ui/components/top-nav.ts
  - src/ui/components/splash-popup.ts
  - src/ui/views/overview-view.ts
  - src/ui/views/milestones-view.ts
  - src/ui/views/drafts-view.ts
  - src/ui/views/docs-view.ts
  - src/ui/views/decisions-view.ts
  - src/ui/views/settings-view.ts
  - src/ui/statistics-tui.ts
  - src/test/tui-app-shell.test.ts
  - src/test/tui-workspace-records-pty.test.ts
  - src/test/cli-root-entry.test.ts
  - src/test/tui-statistics.test.ts
modified_files:
  - src/ui/components/filter-popup.ts
  - src/ui/components/confirm-popup.ts
  - src/ui/components/text-prompt-popup.ts
  - src/ui/components/action-bar.ts
  - src/ui/task-viewer-with-search.ts
  - src/ui/components/top-nav.ts
  - src/ui/components/splash-popup.ts
  - src/ui/views/overview-view.ts
  - src/ui/views/milestones-view.ts
  - src/ui/views/drafts-view.ts
  - src/ui/views/docs-view.ts
  - src/ui/views/decisions-view.ts
  - src/ui/views/settings-view.ts
  - src/ui/statistics-tui.ts
  - src/test/tui-app-shell.test.ts
  - src/test/tui-workspace-records-pty.test.ts
  - src/test/cli-root-entry.test.ts
  - src/test/tui-statistics.test.ts
  - src/ui/app-shell.ts
priority: high
type: enhancement
ordinal: 499000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
TUI close badges, inline action pills, modal buttons, and top navigation tabs currently mix bracket conventions: task popups show x Close (looking like pressing x closes when X means Delete), popup chrome shows bare Esc, inline action strips wrap whole phrases like [N New Task] or [Archived], modal buttons use [ Cancel ] / [ No ], and active top tabs wrap [2 Kanban]. Reserve square brackets strictly for the keyboard key to press ([Key] Action) across all TUI surfaces.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Task detail and modal popup close badges render clickable [Esc] Close (falling back to [Esc] only on ultra-narrow popups < 36 columns)
- [x] #2 InlineActionPill separates shortcut from label so shortcut-backed actions render [Key] Label while mouse-only filter/mode pills render without square brackets
- [x] #3 ConfirmPopup and TextPromptPopup buttons render [Y] Yes / [N] No and [Enter] <Confirm> / [Esc] Cancel instead of bracketed button labels
- [x] #4 TopNav tabs render [1] Overview through [9] Settings with the active tab indicated by the Backlog Teal pill background rather than wrapping [2 Kanban]
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Update createTaskPopup (src/ui/task-viewer-with-search.ts) and createPopupChrome (src/ui/components/filter-popup.ts) to render clickable " [Esc] Close " badges (falling back to " [Esc] " when popup width < 36), and update ConfirmPopup and TextPromptPopup buttons to [Y] Yes / [N] No and [Enter] Save / [Esc] Cancel.
2. Add optional shortcut?: string to InlineActionPill in src/ui/components/action-bar.ts so formatPillText renders [Key] Label for shortcut-backed actions and unbracketed labels/pills for mouse-only filter/view options, and update pill definitions across Overview, Tasks, Milestones, Drafts, Docs, Decisions, Settings, Splash, and Statistics.
3. Update TopNav.formatTabSegment in src/ui/components/top-nav.ts to render [1] Overview .. [9] Settings with Backlog Teal pill active highlighting.
4. Update TUI unit, headless, and PTY tests to verify the [Key] Action convention and run check:types, Biome check, codehygiene, build, and TUI test suites.
<!-- SECTION:PLAN:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Standardized square brackets across the TUI strictly on the [Key] Action convention so brackets always indicate the keyboard key to press:
- Replaced x Close on task detail popups and bare Esc on createPopupChrome modals (plus added a matching top-right badge to CommandPalette) with clickable [Esc] Close badges (falling back to [Esc] only on popups < 36 columns).
- Added optional shortcut?: string to InlineActionPill in src/ui/components/action-bar.ts so keyboard-backed actions render [Key] Label while mouse-only filter/mode pills render without square brackets, and updated all pill definitions across Overview, Tasks, Milestones, Drafts, Docs, Decisions, Settings, Splash, and Statistics.
- Updated ConfirmPopup and TextPromptPopup buttons to [Y] Yes / [N] No and [Enter] <Confirm> / [Esc] Cancel, and formatted CommandPalette shortcut badges as [1]..[9], [R], [0], [?], [q].
- Updated TopNav tabs to [1] Overview through [9] Settings (with Backlog Teal pill background highlighting on the active tab) and Statistics header window pills to [W] followed by unbracketed 14d / 30d / 90d / All pills.
- Verified with bun run check:types (465 files), bun run check (340 files), codehygiene (0 touched squiggles across 19 files), bun run build, and 40/40 TUI, PTY, Statistics, and CLI root-entry tests.
<!-- SECTION:FINAL_SUMMARY:END -->
