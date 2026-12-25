---
id: BACK-913
title: >-
  Fix TUI task mouse clicks, Command Palette focus, Statistics loading state,
  and 1-9 numbered tabs
status: Done
assignee:
  - '@antigravity'
created_date: '2026-12-09T22:14:56Z'
updated_date: '2026-12-09T22:40:52Z'
labels: []
dependencies: []
references:
  - src/ui/tui.ts
  - src/ui/components/top-nav.ts
  - src/ui/components/filter-popup.ts
  - src/ui/views/view-types.ts
  - src/ui/board.ts
  - src/ui/task-viewer-with-search.ts
  - src/ui/views/overview-view.ts
  - src/ui/views/milestones-view.ts
  - src/ui/statistics-tui-model.ts
  - src/ui/statistics-tui.ts
  - src/ui/app-shell.ts
  - src/test/tui-app-shell.test.ts
modified_files:
  - src/ui/tui.ts
  - src/ui/components/filter-popup.ts
  - src/ui/components/top-nav.ts
  - src/ui/views/view-types.ts
  - src/ui/board.ts
  - src/ui/task-viewer-with-search.ts
  - src/ui/views/milestones-view.ts
  - src/ui/views/overview-view.ts
  - src/ui/views/drafts-view.ts
  - src/ui/views/docs-view.ts
  - src/ui/views/decisions-view.ts
  - src/ui/views/settings-view.ts
  - src/ui/components/action-bar.ts
  - src/ui/components/help-popup.ts
  - src/ui/app-shell.ts
  - src/test/tui-workspace-records-pty.test.ts
  - src/test/tui-app-shell.test.ts
priority: high
type: bug
ordinal: 493000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Post-BACK-911 interactive testing surfaced four UX bugs in the 9-tab TUI: legacy non-SGR mouse mode and two-click List behavior break clicking tasks to open or close popups while stuck hover states remain underlined; Kanban and other tab key bindings steal focus and input from the Command Palette while category tags break its row highlight; switching to Statistics freezes on the prior tab without a loading indicator during cross-branch git scans; and top-level tabs lack direct 1-9 number shortcuts and labels.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 SGR mouse mode (?1006) is enabled on TUI screens, single-clicking a Kanban task card opens its detail popup, clicking Close or outside dismisses the popup, and hover states clear cleanly on mouseout without colliding with selection
- [x] #2 Opening the Command Palette (or any shell overlay) pauses background tab key bindings and programmatic focus updates so typing and arrow keys work inside the palette on Kanban and all tabs, with full-row selection highlighting
- [x] #3 Switching to Statistics immediately updates the top tab bar and renders an animated loading indicator with live progress updates while statistics inputs load, canceling cleanly if the user tabs away
- [x] #4 Pressing 1-9 switches directly across the 9 top tabs whenever no text input, search box, move mode, or modal is active, and the top bar displays 1-9 tab numbers when terminal width permits
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Enable SGR mouse mode (?1006) in src/ui/tui.ts so mouse coordinates and release events work across wide terminals.
2. Make Kanban task cards single-click to open task detail popups, add a clear clickable Close badge and backdrop dismissal to createTaskPopup, ensure single-click action/selection works cleanly in Overview and Milestones, clear TopNav hover on mouseout, and remove conflicting hover inverse effects in FilterPopup.
3. Add a shell overlay guard (isOverlayOpen) to ShellTabContext, createScopedKeyBinder, renderBoardTui, and viewTaskEnhanced so CommandPalette and shell modals pause all background tab key listeners and programmatic focus updates, focus palette input on open, restore tab focus on close, and render full-row highlight items without category tag resets.
4. Update AppShell tab switching to highlight the target tab immediately and render an animated loading spinner with live progressCallback updates in mountStatisticsTab, canceling cleanly on unmount.
5. Bind 1-9 in AppShell to jump across the 9 top tabs (when navigation is not blocked), display 1-9 numbers in TopNav when width permits, disable embedded 1-5 bindings in Statistics in favor of arrows/brackets/clicks, and verify with unit/headless mouse+keyboard regression tests, types, Biome, and codehygiene.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Added non-blocking animated loading spinner with progressCallback in mountStatisticsTab, isOverlayOpen guard, and embedded sub-tab key guard (no 1-5 bindings when embedded so 1-9 top tabs work globally).

Verified check:types (0 errors across 674 files), Biome check (0 issues across 17 files), codehygiene (0 squiggles on touched lines), CLI build, and 130+ passing TUI unit and PTY tests.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Enabled SGR mouse reporting (?1006) in createProgram/createScreen, made Kanban task cards and Milestone/single-select picker rows activate on single click, added a clickable Close badge and backdrop dismissal to createTaskPopup, and cleared TopNav hover on mouseout while removing conflicting inverse hover effects in FilterPopup. Added autoFocus:false on chrome bars and passed an isOverlayOpen guard from AppShell into createScopedKeyBinder, renderBoardTui, and viewTaskEnhanced so CommandPalette retains input focus on Kanban and all tabs with full-row selection highlighting. Added a non-blocking animated Braille loading spinner with live progressCallback updates for Statistics in AppShell, and added 1-9 numbered top tabs and global 1-9 tab shortcuts with headless and PTY regression tests.
<!-- SECTION:FINAL_SUMMARY:END -->
