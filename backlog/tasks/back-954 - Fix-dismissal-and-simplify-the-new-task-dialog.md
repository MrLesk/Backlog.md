---
id: BACK-954
title: Fix dismissal and simplify the new task dialog
status: Done
assignee:
  - '@codex'
created_date: '2026-12-12T23:02:31Z'
updated_date: '2026-12-12T23:14:54Z'
labels: []
dependencies: []
references:
  - src/web/components/TaskDetails.tsx
  - src/web/components/Modal.tsx
modified_files:
  - src/test/web-task-details-unsaved-navigation.test.tsx
  - src/web/components/TaskDetails.tsx
  - src/web/components/Modal.tsx
  - src/web/components/DependencyInput.tsx
  - src/web/components/TaskPageLayout.tsx
  - src/web/components/PropertySelect.tsx
  - src/web/components/MarkdownEditor.tsx
  - src/web/components/TaskFileList.tsx
  - src/web/styles/source.css
  - src/web/components/ChipInput.tsx
  - src/web/components/AcceptanceCriteriaEditor.tsx
type: bug
ordinal: 534000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The web task composer appears to have a broken close button. The initial focus misses the title, properties are cramped and four expanded Markdown editors push important controls out of reach.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 A new task or draft starts with focus on its title. Close, Cancel, Escape and backdrop dismissal respect the same unsaved work and saving rules. An open picker consumes Escape first.
- [x] #2 Title, description, main properties and actions fit together on desktop. Secondary editors stay available on demand, the property controls align, and the empty read-only file list is absent.
- [x] #3 The form works on narrow screens, retains optional content and project defaults and still creates tasks and drafts. Existing task editing behavior stays intact.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
- [x] #4 Verify dismissal and creation in a browser with isolated sample data. Review the rebuilt playground at desktop and phone widths.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Cover focus, dismissal and unsaved form data in the existing navigation tests. Route all create exits through the same guard, including status changes and open pickers.
2. Separate the create layout from the reading page. Use a focused title, compact Markdown controls, optional writing sections, aligned property controls and a persistent action row. Keep the existing fields and task model.
3. Test task creation, draft creation, keyboard interaction, layout and the existing edit views. Rebuild the shared playground and verify GitHub Actions.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Reproduced the disabled close button, ignored Escape, loss of a property-only change through Cancel, and loss of unfinished checklist text. Regression tests failed before each fix. The navigation tests now also cover the first Escape in a picker, a save in progress and a declined discard prompt.

Verified in a temporary project that a new task saved its description, priority, dependency, criterion, architecture reference and optional plan. Created a draft at phone width. A prefilled assignee did not prompt on close. Checked the rebuilt playground at 1280 × 720 and 390 × 844. The empty desktop form fits without scrolling and the phone view keeps actions visible. Type checks, Biome, the build and 120 tests in nine focused files passed.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
The close button was disabled by the dialog’s Escape setting. Close, Cancel, Escape and backdrop clicks now use the same unsaved work check and wait for an active save. New tasks and drafts focus the title, keep actions in view and open secondary editors on demand. Verified the creation and dismissal flows in the browser and the focused test suite.
<!-- SECTION:FINAL_SUMMARY:END -->
