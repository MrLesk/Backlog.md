---
id: BACK-978
title: Keep task titles and setup paths readable in narrow browser layouts
status: Done
assignee:
  - '@codex'
created_date: '2026-12-13T23:10:44Z'
updated_date: '2026-12-13T23:12:26Z'
field_updated_at:
  status: '2026-12-13T23:12:26.747Z'
  content: '2026-12-13T23:12:26.747Z'
labels: []
dependencies: []
references:
  - src/web/components/SuperprojectTasksView.tsx
  - src/web/components/InitializationAdvancedSettings.tsx
modified_files:
  - src/web/components/SuperprojectTasksView.tsx
  - src/web/components/InitializationScreen.tsx
  - src/web/components/InitializationAdvancedSettings.tsx
type: bug
ordinal: 557000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
In All tasks, a long project name and the question or checklist indicators take all the space from the title at phone widths. The custom folder card in setup also prints the full machine path outside its column even on desktop.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 In a narrow All tasks list, the task title, ID, project and existing indicators stay readable and the row still opens the correct task. Keep the compact layout when space allows.
- [x] #2 The advanced folder choice, path hint and summary name the project-root config file without overflowing, even when the working directory is long.
- [x] #3 Check both layouts in Chrome, then run types, Biome and relevant tests.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Use Chrome to compare the 390px workspace list against the desktop version and inspect the same setup choices with a long working path.
2. Let text and project information wrap by available list width without hiding controls. Keep the broad layout. Reuse the root config filename for the existing project-relative labels.
3. Recheck the affected paths visually and run the existing workspace navigation and setup checks. DOM tests do not measure text width.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Chrome reproduced the lost task titles at 390 px and the absolute path spilling beyond the setup card at desktop width. Checked the rebuilt app at 320, 390, 768 and desktop widths. The phone rows wrap without losing the badges or owner. Following STORE-3 opened the correct task. The advanced option, hint and summary now show the root config filename and the existing desktop row stays compact.
Server setup and workspace tests passed (5 + 5), plus Bun type checking, tsc, Biome, build and Code Hygiene on the changed lines. The change concerns rendered widths, so it was verified in the browser rather than by testing CSS class names.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
All tasks wraps its titles and project names when a narrow list would leave no room for them. Setup uses the same config filename constants as the rest of the app and no longer carries an absolute path through the form.
<!-- SECTION:FINAL_SUMMARY:END -->
