---
id: BACK-918
title: Fix TopNav hover underline bleeding across subsequent tabs
status: Done
assignee:
  - '@antigravity'
created_date: '2026-12-10T22:02:14Z'
updated_date: '2026-12-10T22:05:52Z'
labels: []
dependencies: []
references:
  - src/ui/theme.ts
  - src/ui/components/top-nav.ts
  - src/test/tui-app-shell.test.ts
modified_files:
  - src/ui/theme.ts
  - src/ui/components/top-nav.ts
  - src/test/tui-app-shell.test.ts
priority: high
type: bug
ordinal: 498000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Hovering a TopNav tab calls tuiFg with both underline and bold, emitting nested {bold}{underline}...{/underline}{/bold} tags. Blessed _parseTags shares a single boolean flag stack across bold, underline, and inverse, so closing {/underline} while bold remains on the stack re-emits bold (\x1b[1m) instead of underline-off (\x1b[24m), underlining every tab to the right of the hovered tab.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 tuiFg and tuiPill emit explicit SGR attribute-off resets when combining nested boolean flags so underline and bold never leak past the styled span
- [x] #2 TopNav hovered tab styling underlines only the hovered tab label without underlining outer padding spaces or neighboring tabs
- [x] #3 Headless TUI cell-style test verifies hovering a TopNav tab underlines only that tab and clears cleanly on mouseout
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Update tuiFg and tuiPill in src/ui/theme.ts to emit single combined blessed flag tags ({bold,underline} and {inverse,bold}) so blessed _parseTags pops one entry from its shared flag stack and emits both turn-off SGR codes (\x1b[22;24m and \x1b[27;22m).
2. Update TopNav.formatTabSegment in src/ui/components/top-nav.ts so leading and trailing padding spaces stay outside the underlined hovered tab text.
3. Add a cell-level screen style inspection test in src/test/tui-app-shell.test.ts verifying hovered tab cells have underline active, neighboring tabs to the right have underline off, and mouseout clears all underlines.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Used native combined blessed flag tags ({bold,underline}...{/bold,underline} and {inverse,bold}...{/inverse,bold}) so stripBlessedTags/visibleWidth remain exact while _parseTags emits \x1b[22;24m and \x1b[27;22m cleanly. Verified check:types, Biome, codehygiene, build, and 57 assertions in tui-app-shell.test.ts.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Fixed TopNav hover underline bleeding across subsequent tabs by combining boolean flag tags into single blessed {bold,underline} and {inverse,bold} spans in src/ui/theme.ts so _parseTags emits both attribute-off SGR codes on close, and moved outer padding spaces outside the underlined hover span in src/ui/components/top-nav.ts. Added cell-level SGR underline assertions in src/test/tui-app-shell.test.ts.
<!-- SECTION:FINAL_SUMMARY:END -->
