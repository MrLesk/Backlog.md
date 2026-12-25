---
id: BACK-961
title: Unify task dropdowns and sections and add icons to the implementation fields
status: Done
assignee:
  - '@codex'
created_date: '2026-12-13T17:21:14Z'
updated_date: '2026-12-13T17:29:19Z'
field_updated_at:
  status: '2026-12-13T17:29:19.544Z'
  content: '2026-12-13T17:29:19.544Z'
labels: []
dependencies: []
references:
  - src/web/components/TaskPageLayout.tsx
  - src/web/components/TaskProperties.tsx
  - src/web/components/TaskFilterPanel.tsx
modified_files:
  - src/web/components/TaskPageLayout.tsx
  - src/web/components/ui/icons.tsx
  - src/web/components/TaskSections.tsx
  - src/web/components/TaskDetails.tsx
  - src/web/components/TaskProperties.tsx
  - src/web/components/TaskFileList.tsx
  - src/web/components/TaskReferences.tsx
  - src/web/components/AcceptanceCriteriaEditor.tsx
  - src/web/components/ui/controls.ts
  - src/web/components/ui/SelectPopover.tsx
  - src/web/components/PropertySelect.tsx
  - src/web/components/TaskFilterPanel.tsx
  - src/web/components/LabelFilterDropdown.tsx
  - src/web/styles/source.css
  - src/web/components/ChipInput.tsx
  - src/web/components/DependencyInput.tsx
  - src/test/web-task-details-unsaved-navigation.test.tsx
type: enhancement
ordinal: 541000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Task fields and filters use different dropdown styles. In the single task editor some lists have extra cards and smaller controls, and the three expandable sections are difficult to tell apart.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Editable task dropdowns use the visible border, background, spacing, typography and arrow of the filter controls. Property labels stay separate and read-only values remain distinguishable.
- [x] #2 The panel and full page use flat task sections with consistent headings and spacing. Checklist, reference, file and decision rows use matching inputs and Add buttons.
- [x] #3 Implementation plan, implementation notes and final summary have distinct icons and retain accessible keyboard and click controls for expanding and collapsing.
- [x] #4 Verify creation, editing and reading on desktop and a narrow screen, including both layouts and the map panel.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Share the filter field styling with the task property controls and retain the current labels and editing rules.
2. Use flat, aligned sections and common Add controls in the task panel and full page. Add list, writing and document icons to the expandable rows, with the arrows on the right.
3. Exercise the controls in a browser and run the existing UI checks. Keep the pending motion changes separate.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
In WebKit, clicking the task status left focus on the task. Escape closed the task while its dropdown was open. Reproduced in the browser and the existing Escape regression test, then focused the trigger on open so the list receives keyboard events.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Task properties and filters now share a dropdown style. Flat sections use matching inputs and Add buttons. A list, pencil and document distinguish the three expandable fields. Opening a dropdown moves focus to the control so Escape closes the dropdown in WebKit. Verified the focus regression before and after the fix. Types, Biome, the build and all 249 browser DOM tests passed. Checked task creation, reading and editing in Chromium and WebKit across the panel, full page and narrow layouts, including the Groma panel.
<!-- SECTION:FINAL_SUMMARY:END -->
