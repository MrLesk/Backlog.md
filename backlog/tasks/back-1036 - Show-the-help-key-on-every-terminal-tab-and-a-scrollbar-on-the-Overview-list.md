---
id: BACK-1036
title: Show the help key on every terminal tab and a scrollbar on the Overview list
status: Done
assignee:
  - '@claude'
created_date: '2026-12-15T22:23:23Z'
updated_date: '2026-12-16T02:34:09Z'
field_updated_at:
  status: '2026-12-16T02:34:09.859Z'
  assignee: '2026-12-16T02:33:37.873Z'
  content: '2026-12-16T02:34:09.859Z'
labels: []
dependencies: []
references:
  - src/ui/views/overview-view.ts
  - src/ui/views/milestones-view.ts
modified_files:
  - src/ui/footer-content.ts
  - src/ui/statistics-tui.ts
  - src/ui/views/overview-view.ts
  - src/ui/views/milestones-view.ts
  - src/ui/views/drafts-view.ts
  - src/ui/views/docs-view.ts
  - src/ui/views/decisions-view.ts
  - src/ui/views/settings-view.ts
  - src/test/tui-app-shell.test.ts
type: bug
ordinal: 615000
workflow_history:
  - at: '2026-12-15T22:23:24Z'
    status: To Do
  - at: '2026-12-16T02:33:37Z'
    from: To Do
    status: In Progress
  - at: '2026-12-16T02:34:09Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3, 4], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Below 123 columns the top bar drops [Ctrl+P] and [?], and seven tabs (workspace Overview, Milestones, Drafts, Docs, ADRs, Stats, Settings) do not list [?]Help in their footer, so a person in an 80-column terminal cannot see how to get help. At 80x24 the workspace Overview pushes its project rows below the fold with no scrollbar, unlike Docs, ADRs and Settings.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Every terminal tab's footer lists [?]Help, at workspace and project scope.
- [x] #2 Pressing ? on each of those tabs opens the keyboard shortcuts.
- [x] #3 The workspace and project Overview lists show a scrollbar when their rows do not fit, like the Docs list.
- [x] #4 Footers stay readable at 80x24.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. No shared path existed: Kanban and Tasks (src/ui/footer-content.ts) and the project Overview each wrote their own "[?]Help | [q]Quit". Add one helper, formatShellKeyHints in src/ui/footer-content.ts, for the two hints of every tab whose ? and q keys the app shell handles (app-shell.ts: every tab except Kanban and Tasks, which bind those keys themselves and keep their own footers).
2. End the footers of the project and workspace Overview, Milestones, Drafts, Docs, Decisions and Settings with that helper instead of their own "[q]Quit". Letter case stays as it is.
3. Statistics draws its footer in a one-row box that cuts off what does not fit, so at 80 columns the workspace footer already lost [q]Quit. Move it onto the shared ActionBar, which wraps the footer and resizes the body, and end it with the helper inside the shell (standalone statistics has no help screen, so it keeps [q]Quit alone).
4. Give the workspace and project Overview lists the scrollbar the Docs, ADR and Settings readers use (one-column thumb in borderMuted). Keep the labels as wide as before: the list takes the right padding column for the scrollbar.
5. Tests in src/test/tui-app-shell.test.ts at 80x24: every tab footer lists [?]Help and ? opens Keyboard Shortcuts, at project scope (all nine tabs) and at a workspace root (Overview and Statistics). Show both failing before the change.
6. Check at 80x24 in a real pseudo-terminal (tmux) and with the headless screen; run the type check, Biome and the focused terminal tests.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Change:
- src/ui/footer-content.ts: formatShellKeyHints(theme) returns "[?]Help | [q]Quit" in the theme's accent colour. It is the one source for the tabs whose ? and q keys the app shell handles. Kanban and Tasks keep their own footer builders in the same file, because they bind ? and q themselves.
- The project Overview, workspace Overview, Milestones, Drafts, Docs, Decisions and Settings end their ActionBar footers with it. The project Overview already listed Help and now uses the helper instead of its own copy.
- src/ui/statistics-tui.ts: the footer moved from a one-row box onto ActionBar, which wraps by " | " segments, keeps the click zones and resizes the body (onLayoutChange). Inside the shell it ends with formatShellKeyHints. Standalone statistics (renderStatisticsTui, called only by tests) has no help screen, so it ends with [q]Quit alone. Before, the workspace Statistics footer at 80 columns was one row and cut off its last hints, including [q]Quit.
- src/ui/views/overview-view.ts: both Overview lists have the scrollbar the Docs, ADR and Settings readers use. The widget library keeps a list's last column for the scrollbar, so each list now takes the right padding column (width 100%-3 instead of 100%-4), and overviewLabels leaves one more column. The labels stay as wide as before.
- ? already opened the keyboard shortcuts on these tabs through the shell's ? key; no key handling changed. The top bar still drops [Ctrl+P] and [?] below 123 columns; the footer now carries the hint there.

AC #3 wording: the Docs list itself has no scrollbar; the Docs reader, the ADR reader and the Settings summary do. The Overview lists use that scrollbar.

Verification:
- Headless screen at 80x24 (scratch probe in /private/tmp/claude-501/s/454321329937/scratchpad/back-1036): before, the footers of the workspace Overview, Milestones, Drafts, Docs, ADRs, Stats and Settings ended with [q]Quit and no Help, and the workspace Stats footer was cut off after [↑↓]Scroll. After, each ends with [?]Help | [q]Quit, wrapping to a second row where needed. ? opens Keyboard Shortcuts on every tab at project scope, on every tab of a project chosen at a workspace root, and on the workspace Overview and Statistics. The Overview rows are character for character the same as before. The workspace Overview thumb moves from the top row to the bottom row as the selection goes down 25 projects; a list whose rows fit draws no thumb.
- Real pseudo-terminal: tmux at 80x24 running the source CLI on a scratch workspace with 25 projects. The workspace Overview footer reads "[?]Help | [q]Quit" on its second row; the thumb sits in the last column before the border and moves from row 2 to row 20 after 30 j presses; workspace Stats wraps to "[?]Help | [q]Quit"; with --project ., all nine tabs list [?]Help and ? opens Keyboard Shortcuts on each. Session stopped.
- Tests: two new tests in src/test/tui-app-shell.test.ts (all nine tabs at project scope; workspace Overview and Statistics) fail against the old footers (both time out waiting for [?]Help) and pass with the change. tui-app-shell, tui-statistics and tui-edit-outcome-notice: 49 pass. The label width change is needed: without it, "fits Overview counts and keeps the selected draft across resizes" and "shows the owner and opens the correct workspace draft when IDs repeat" lost the end of their labels to the scrollbar column.
- bun run check:types and bun run check . pass. codehygiene: no findings in the changed files.
- Not run: the RUN_INTERACTIVE_TUI_TESTS pseudo-terminal suite (Linux in CI) and the full test suite (machine load).
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Below 123 columns the top bar drops [Ctrl+P] and [?], so the footer is where an 80-column terminal shows the help key. Every terminal tab's footer now ends with [?]Help | [q]Quit, at project and workspace scope, and ? opens the keyboard shortcuts on each tab. One helper in src/ui/footer-content.ts, formatShellKeyHints, supplies those hints for every tab whose ? and q keys the app shell handles; Kanban and Tasks already listed them. Statistics now uses the shared ActionBar, so its footer wraps instead of being cut off at 80 columns, where it had lost [q]Quit. The workspace and project Overview lists show the scrollbar of the Docs, ADR and Settings readers when their rows do not fit, and their labels keep their width. Verified at 80x24 in tmux and with the headless screen, by two new shell tests that fail on the old footers, by the focused terminal tests, the type check and Biome.
<!-- SECTION:FINAL_SUMMARY:END -->
