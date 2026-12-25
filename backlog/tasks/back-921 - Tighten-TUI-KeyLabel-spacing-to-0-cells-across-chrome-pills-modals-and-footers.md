---
id: BACK-921
title: >-
  Tighten TUI [Key]Label spacing to 0 cells across chrome, pills, modals, and
  footers
status: Done
assignee:
  - '@antigravity'
created_date: '2026-12-11T07:09:35Z'
updated_date: '2026-12-11T07:17:39Z'
labels: []
dependencies: []
modified_files:
  - src/ui/components/top-nav.ts
  - src/ui/components/filter-popup.ts
  - src/ui/components/confirm-popup.ts
  - src/ui/components/text-prompt-popup.ts
  - src/ui/components/task-composer.ts
  - src/ui/components/task-questions.ts
  - src/ui/components/question-decision.ts
  - src/ui/components/help-popup.ts
  - src/ui/components/splash-popup.ts
  - src/ui/components/action-bar.ts
  - src/ui/app-shell.ts
  - src/ui/footer-content.ts
  - src/ui/board.ts
  - src/ui/task-viewer-with-search.ts
  - src/ui/superproject-tui.ts
  - src/ui/tui.ts
  - src/ui/statistics-tui.ts
  - src/ui/views/overview-view.ts
  - src/ui/views/milestones-view.ts
  - src/ui/views/drafts-view.ts
  - src/ui/views/docs-view.ts
  - src/ui/views/decisions-view.ts
  - src/ui/views/settings-view.ts
  - src/test/tui-workspace-records-pty.test.ts
  - src/test/cli-root-entry.test.ts
  - src/test/tui-statistics.test.ts
  - src/test/tui-app-shell.test.ts
  - src/test/board-tui-move.test.ts
priority: high
type: enhancement
ordinal: 501000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Remove the 1-cell space between closing ] and its adjacent action/tab label across all TUI surfaces ([1]Overview, [Esc]Close, [N]New Task, [Enter]Save, [Tab]Next Tab) so the closing bracket's natural right bearing acts as a compact visual gap while saving horizontal width. Keep the column gap only in the vertical two-column Keyboard Shortcuts help table.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 TopNav tabs and standalone Statistics sub-tabs render [1]Overview..[9]Settings and [1]Pulse & Flow..[4]Workload with 0 space cells after ]
- [x] #2 Popup close badges ([Esc]Close) and modal buttons ([Y]Yes / [N]No, [Enter]<Confirm> / [Esc]Cancel) render 0 space cells after ]
- [x] #3 InlineActionPill shortcut pills and Settings action rows render [Key]Label with 0 space cells after ]
- [x] #4 All TUI footer and modal help bars render [Key]Action with 0 space cells after ] while preserving click hit-testing and the vertical Keyboard Shortcuts table column gap
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Update TopNav (src/ui/components/top-nav.ts) and standalone Statistics sub-tabs (src/ui/statistics-tui.ts) to render [Key]Label without a space after ].
2. Update popup close badges (filter-popup.ts, task-viewer-with-search.ts, app-shell.ts) and modal buttons (confirm-popup.ts, text-prompt-popup.ts) to [Esc]Close, [Y]Yes / [N]No, and [Enter]<Confirm> / [Esc]Cancel, adjusting hit-test widths where needed.
3. Update formatPillText in src/ui/components/action-bar.ts plus Settings rows and empty-state hints (settings-view.ts, overview-view.ts, drafts-view.ts, docs-view.ts, decisions-view.ts) to [Key]Label.
4. Update all footer and popup helpText bars across footer-content.ts, board.ts, task-viewer-with-search.ts, superproject-tui.ts, tui.ts, views/*, and components/* (leaving help-popup.ts's vertical shortcut table column gap intact) and verify hit-test offsets.
5. Update TUI tests and run check:types, Biome, codehygiene, build, and TUI test suites.
<!-- SECTION:PLAN:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Tightened TUI [Key]Label spacing to 0 space cells between ] and its adjacent action or tab label across all TUI surfaces:
- Updated TopNav ([1]Overview..[9]Settings) and standalone Statistics sub-tabs ([1]Pulse & Flow..[4]Workload) to 0-space [Key]Label formatting, reducing TopNav's full-label width by 9 columns.
- Updated popup close badges ([Esc]Close) across filter-popup.ts, task-viewer-with-search.ts, and app-shell.ts CommandPalette, plus modal buttons ([Y]Yes / [N]No in confirm-popup.ts and [Enter]<Confirm> / [Esc]Cancel in text-prompt-popup.ts).
- Updated formatPillText in action-bar.ts, Settings rows ([+]Add Definition of Done Item, [E]Open config.yml in Editor), and empty-state hints across views to [Key]Label.
- Updated all TUI footer and modal helpText bars across footer-content.ts, board.ts, task-viewer-with-search.ts, superproject-tui.ts, tui.ts, statistics-tui.ts, views/*, and components/* (preserving click hit-test offsets and keeping the vertical two-column Keyboard Shortcuts table gap in help-popup.ts).
- Verified with bun run check:types (468 files), Biome check across all 28 touched files, codehygiene (0 touched squiggles), bun run build, and 40/40 TUI, PTY, Statistics, and CLI root-entry tests.
<!-- SECTION:FINAL_SUMMARY:END -->
