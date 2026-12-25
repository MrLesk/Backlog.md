---
id: BACK-960
title: Restore visible Markdown commands and the text cursor in task descriptions
status: Done
assignee:
  - '@codex'
created_date: '2026-12-13T17:09:06Z'
updated_date: '2026-12-13T17:12:46Z'
field_updated_at:
  status: '2026-12-13T17:12:46.723Z'
  content: '2026-12-13T17:12:46.723Z'
labels: []
dependencies: []
references:
  - src/web/components/MarkdownEditor.tsx
  - src/web/styles/source.css
  - src/web/components/markdown-editor/EditorToolbar.tsx
modified_files:
  - src/test/web-task-details-unsaved-navigation.test.tsx
  - src/web/components/MarkdownEditor.tsx
  - src/web/styles/source.css
  - src/web/components/markdown-editor/EditorToolbar.tsx
type: bug
ordinal: 540000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The task editor hides formatting under Aa. In the dark theme the focused editor draws a black cursor against the dark background, so the insertion point is hard to find.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The focused Markdown editor shows a visible blinking insertion point on empty and filled lines in both themes.
- [x] #2 Task descriptions show the editor commands immediately in Write and Split in the panel and full page. Formatting works, Preview stays clean and the toolbar can still collapse.
- [x] #3 Verify task creation and editing in Chromium and WebKit, including a narrow panel.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Reproduce in the live task panel and add coverage for using a formatting command immediately in a new task. 2. Open the existing command bar by default and let the native caret use the current theme text color. 3. Check both layouts, Write, Split, Preview, and light and dark styling on desktop and a narrow screen. Run browser tests and repository checks.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Verified a related problem in the new panel. Insert link extended 215 px beyond the editor, and the code menu clipped on the left after expanding. Check each menu against the toolbar bounds as it wraps.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
The native cursor follows the active theme, task editors show the formatting commands by default and Aa can still collapse them. Each menu stays within the toolbar when the buttons wrap. In Chromium and WebKit, captured the cursor blinking on empty and filled lines in both themes. Verified Bold, link insertion, Write, Split, Preview, panel and page editing, and menu placement down to 320 px. The regression test failed before the fix. All 249 browser DOM tests, type checks, Biome and the build passed.
<!-- SECTION:FINAL_SUMMARY:END -->
