---
id: BACK-1103
title: Remove redundant borders around browser property dropdowns
status: Done
assignee:
  - '@codex'
created_date: '2026-12-21T19:44:40Z'
updated_date: '2026-12-21T19:48:02Z'
field_updated_at:
  status: '2026-12-21T19:48:02.782Z'
  content: '2026-12-21T19:48:02.782Z'
labels: []
dependencies: []
references:
  - src/web/components/DecisionStatus.tsx
  - src/web/components/PropertySelect.tsx
modified_files:
  - src/web/components/DecisionStatus.tsx
type: enhancement
ordinal: 679000
workflow_history:
  - at: '2026-12-21T19:44:42Z'
    status: To Do
  - at: '2026-12-21T19:45:07Z'
    from: To Do
    status: In Progress
  - at: '2026-12-21T19:48:02Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2], dod: [1, 2, 3, 4]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
In decision Properties, the status dropdown has a second outline around its badge. This makes one field look like two controls. Check the same pattern across browser property fields.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Status and equivalent dropdowns show one clear control with the same labels, values, contrast and dropdown cue.
- [x] #2 Keyboard focus, selection, editing and read-only views still work. Other cards and layouts stay unchanged.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
- [x] #4 Compare before and after screenshots in a browser and run the relevant browser tests.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Compare decision, task, document and settings fields in Chromium, including hover and focus.
2. Use a single shared dropdown trigger wherever a badge duplicates its outline. Keep read-only badges and other field layouts intact.
3. Verify keyboard use, editing, read-only rendering, both themes and narrow layouts, then run focused tests and repository checks.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Chromium showed two borders on hover in the decision reader, editor and create form. Task and Settings dropdowns showed one. Document and task chips have separate remove controls. Kept their layout and the read-only status badge.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
The decision status button now carries the badge styling and uses the shared dropdown arrow. Chromium screenshots confirmed one hover border instead of two in read, edit and create views in both themes. Verified narrow layout, visible keyboard focus, Escape, keyboard selection, focus after saving, persistence after reload and a read-only export. Type and lint checks passed, as did 32 focused tests across web-records-2-0, web-ui-library and web-markdown-editor-and-panel. Code hygiene reported no findings.
<!-- SECTION:FINAL_SUMMARY:END -->
