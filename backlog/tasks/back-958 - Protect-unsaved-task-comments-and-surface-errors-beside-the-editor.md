---
id: BACK-958
title: Protect unsaved task comments and surface errors beside the editor
status: Done
assignee:
  - '@codex'
created_date: '2026-12-13T10:41:44Z'
updated_date: '2026-12-13T11:08:00Z'
field_updated_at:
  status: '2026-12-13T11:08:00.649Z'
  content: '2026-12-13T11:08:00.649Z'
labels: []
dependencies: []
references:
  - https://github.com/MrLesk/Backlog.md/issues/1326
  - src/web/components/TaskDetails.tsx
  - src/ui/task-viewer-with-search.ts
  - src/cli.ts
modified_files:
  - src/test/web-task-details-unsaved-navigation.test.tsx
  - src/test/cli-task-view-edit.test.ts
  - src/utils/task-comment.ts
  - src/core/backlog.ts
  - src/markdown/structured-sections.ts
  - src/utils/task-edit-builder.ts
  - src/cli.ts
  - src/web/components/TaskDetails.tsx
  - src/test/tui-app-shell.test.ts
  - src/ui/components/task-comment.ts
  - src/ui/task-viewer-with-search.ts
  - src/ui/components/help-popup.ts
  - src/test/server-search-endpoint.test.ts
  - src/core/task-lifecycle.ts
  - src/guidelines/human-instructions/authoring.md
  - src/ui/components/composer-input.ts
  - src/ui/components/task-composer.ts
  - src/test/tui-task-composer.test.ts
  - src/ui/components/confirm-popup.ts
ordinal: 538000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
A task can appear saved while a comment is lost on closing the browser editor. Check how a human reads and adds comments on all three surfaces and make comment outcomes clear.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Saving a task with a pending comment cannot silently lose it or post it twice.
- [x] #2 Validation and write failures keep the text available for correction at the composer. Leaving a draft requires an explicit choice.
- [x] #3 Review and verify reading, attribution, adding and validation in CLI, terminal and web, and address concrete gaps.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Cover lost drafts during save, cancellation and preview navigation in the existing task editor tests. Verify persisted text in a temporary project.
2. Save pending comments with the task in one update. Keep Add comment available separately, show errors beside the draft and protect it on exit.
3. Exercise CLI, TUI and API append and read paths. Address silent input loss and let people comment from the task viewer. Run checks and review in isolation from pending visual changes.

4. Reuse the task composer’s cursor and text handling for comment text and author. Verify that Backspace corrects a typo and Tab inside a word switches fields without editing the comment.

5. Prevent the colored confirmation row from wrapping the Keep editing label and verify both color modes.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Reproduced #1326 and added coverage in the existing web navigation tests. A compiled build in Chromium kept the error with the comment in a long task, retained the draft after a rejected write, and asked before leaving on Close, Cancel and Escape. Ctrl+S saved a comment alone. Save sent text and a task edit together. Add comment then Save persisted a single copy. Reopening the task and reading the stored comments confirmed the results.

The CLI accepted author-only and blank input and the API silently dropped a blank entry in a batch. Tests confirmed both now reject incomplete comments without saving the other edits. Verified repeated comments, attribution, the shipped help and authoring instructions. In the terminal, the first keyboard check showed a typo survived Backspace and Tab inserted a character mid-word. Shared composer handling corrected both. The task viewer and Markdown retained the corrected multiline text and author exactly once.

bun run check:types, bun run check and bun run build passed on the isolated changes. The CLI, core, API and terminal run passed 137 tests with one unrelated draft picker test skipped. 37 web tests passed separately. After sharing text handling, both terminal suites passed all 86 tests including the new keyboard regression. Reviewed with codehygiene. Also checked types with the pending local UI changes.

Ubuntu CI showed only Keep on the cancellation button. Reproduced with NO_COLOR unset and TERM=xterm-256color. The shared confirmation widget wraps a multiword button label on a single-row control when it includes color tags.

The shared confirm buttons fit their calculated row width. Disabling wrapping on their one-line row fixed the clipped label without changing the text or the test. The regression failed before the fix with color enabled. Afterward all 18 shell tests passed in color, and the same comment test passed in truecolor and monochrome. Types, Biome, the build and codehygiene passed.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Save includes pending comments in the same revision-checked task update. Validation errors appear at the comment field, and leaving asks before discarding text. Add comment remains available for posting immediately. CLI and API reject incomplete comments. In the Tasks tab, C opens a multiline comment with an optional author. Verified reading and writing through the CLI, terminal and a compiled web app.
<!-- SECTION:FINAL_SUMMARY:END -->
