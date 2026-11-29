---
id: BACK-837
title: Move the pages without a redesign slice onto the shared colors
status: Done
assignee:
  - '@codex'
created_date: '2026-11-23T21:24:00Z'
updated_date: '2026-11-29T22:05:00Z'
labels:
  - web
dependencies:
  - BACK-828
references:
  - src/web/components/MilestonesPage.tsx
  - src/web/components/DraftsList.tsx
  - src/web/components/Statistics.tsx
  - src/web/components/Settings.tsx
  - src/web/components/InitializationScreen.tsx
  - src/web/components/Modal.tsx
  - src/web/components/CleanupModal.tsx
  - src/web/components/DuplicateIdRepairModal.tsx
  - src/web/components/ErrorBoundary.tsx
  - src/web/components/SuccessToast.tsx
modified_files:
  - src/web/components/MilestonesPage.tsx
  - src/web/components/MilestoneTaskRow.tsx
  - src/web/components/DraftsList.tsx
  - src/web/components/Settings.tsx
  - src/web/components/Statistics.tsx
  - src/web/components/InitializationScreen.tsx
  - src/web/components/CleanupModal.tsx
  - src/web/components/DuplicateIdRepairModal.tsx
  - src/web/components/DuplicateIdWarning.tsx
  - src/web/components/ErrorBoundary.tsx
  - src/web/components/SuccessToast.tsx
  - src/web/components/LoadingSpinner.tsx
  - src/web/components/AmbiguousIdNotice.tsx
  - src/web/components/Board.tsx
  - src/web/components/SideNavigation.tsx
  - src/web/App.tsx
priority: medium
type: enhancement
ordinal: 436000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
BACK-828 introduces the shared colors, type and page shell of the web redesign. Pages that have their own redesign task move to the new colors there: the task pages in BACK-829, the task page in BACK-830, documents in BACK-832 and decisions in BACK-833.

Milestones, Drafts, Statistics, Settings, the initialization screen and the shared dialogs have no such task. After BACK-828 they still use raw Tailwind gray and blue utilities inside the new shell, so the app looks mixed: a navy and teal shell around gray pages with blue buttons.

On 2026-11-23 the maintainer chose to keep BACK-828 small and to recolor these pages in one separate task. This is that task. It moves colors, radii and type details onto the tokens from BACK-828. It does not change the layout, the wording or the behavior of any page.

Related: BACK-668 replaces dead `rounded-full` classes in some of the same components. Whichever of the two tasks is done second should not undo the other.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Milestones, Drafts, Statistics, Settings, the initialization screen and the shared dialogs (the modal frame, cleanup, duplicate ID repair, toasts and error states) use the color, radius and type tokens from BACK-828, and no raw Tailwind gray or blue utility is left in their components.
- [x] #2 Primary actions on these pages use the ink color with on-ink text, and focus is visible on every control in both themes.
- [x] #3 Text on these pages reaches a contrast ratio of at least 4.5:1 and marks at least 3:1 against their background in both themes, checked by calculation.
- [x] #4 Layout, wording, routes, filters, API requests and behavior of these pages do not change.
- [x] #5 The pages are checked in the running browser UI in light and dark, at desktop and narrow widths.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Compare the five existing page layouts and their shared dialogs with BACK-828 color, radius and typography roles. Capture initial live pages in both themes on desktop and at narrow width.
2. Replace old palette utilities in those components with the existing theme tokens. Keep the markup, copy, actions, data and layout in place. Use the established keyboard focus treatment, including the settings switches.
3. Walk the same live pages, dialogs, notices and errors after the changes. Check text and mark contrast by calculation, inspect visible keyboard focus, and compare screenshots and interaction results.
4. Run the scoped web tests, TypeScript, Biome and a compiled build. Review the diff for changes outside the theme.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Verified the compiled browser in Chrome with temporary projects at 1440×900 and 390×844, light and dark. The 21 views included setup, Milestones and its dialogs, Drafts, Statistics, Settings, duplicate repair, cleanup confirmation, loading and error notices, and a save toast. All 1,508 rendered contrast checks passed. Minimum text contrast was 5.01:1 in light and 4.94:1 in dark. Minimum mark contrast was 3.66:1 and 5.36:1, and focus 3.47:1 and 6.40:1. All 444 enabled controls checked showed keyboard focus. The 600 measured heading and control boxes kept their wording and position within two pixels. Forced duplicate-plan and failure responses exercised their real UI. Sidebar search/load errors and a failed board move were also checked in both themes. The 114 focused tests passed together with types, Biome and the build.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Milestones, Drafts, Statistics, Settings, setup, shared notices and dialogs use the redesign colors, type and radii. Labels, routes, data and layout are preserved. The browser walkthrough covered light and dark at desktop and narrow widths. Keyboard focus and measured text and mark contrasts met their targets.
<!-- SECTION:FINAL_SUMMARY:END -->
