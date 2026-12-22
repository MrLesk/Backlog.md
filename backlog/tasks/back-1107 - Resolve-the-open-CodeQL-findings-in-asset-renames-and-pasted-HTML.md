---
id: BACK-1107
title: Resolve the open CodeQL findings in asset renames and pasted HTML
status: Done
assignee:
  - '@claude'
created_date: '2026-12-22T22:13:41Z'
updated_date: '2026-12-22T22:27:07Z'
field_updated_at:
  content: '2026-12-22T22:27:07.398Z'
  status: '2026-12-22T22:27:07.398Z'
labels: []
dependencies: []
modified_files:
  - src/core/assets.ts
  - src/web/components/markdown-editor/html-to-markdown.ts
  - src/test/core-records-lifecycle.test.ts
  - src/test/web-markdown-editor-and-panel.test.tsx
priority: medium
type: bug
ordinal: 680000
workflow_history:
  - at: '2026-12-22T22:13:43Z'
    status: In Progress
  - at: '2026-12-22T22:24:19Z'
    checked: {ac: [1, 2, 3], dod: [1, 2, 3]}
  - at: '2026-12-22T22:27:07Z'
    from: In Progress
    status: Done
    checked: {ac: [4]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
GitHub code scanning reports three findings on main. Two change what a paste into the browser editor saves: a table cell containing a backslash before a pipe is split in two, which drops the last cell of the row, and links with a script address such as JavaScript: are kept when the scheme is not all lowercase. The browser preview does not run those links, but they stay in the saved Markdown. The third is a slow attachment pattern used when a record moves between projects. In Bun it costs about 0.3 seconds on text that repeats "./" many times and still gives the right result, so it is a cleanup rather than a hang.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 A pasted table cell containing a backslash before a pipe stays one cell and shows the original text
- [x] #2 Pasted links with a javascript, data or vbscript address in any letter case keep their text and lose the address
- [x] #3 Renaming an attachment while a record moves still updates every reference and keeps the folder written in front of it
- [x] #4 CodeQL reports no open finding in src/core/assets.ts or html-to-markdown.ts for the change
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Extend the browser editor paste test so both paste problems fail first. Cover the attachment rename, which has no test yet.
2. In html-to-markdown.ts, double the backslashes in front of an escaped table pipe and check link schemes without regard to case.
3. Drop the optional "./" prefix from both patterns in src/core/assets.ts. The filename match does not need it and the text before "assets/" is kept as it is.
4. Run the focused tests, types, Biome and the full suite, then confirm the CodeQL result on the pull request.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
The paste test failed before the fix on both the table cell and the script links. The old and new attachment patterns gave the same result on 200,000 random texts, and promoting a document with a renamed image still updates its link. In the full local run, 2086 tests passed and 2 failed: the npm registry test needs npm 12.2 or later and fails the same way without this change, and a file-watcher timing test in content-store.test.ts passed on three reruns. A backslash before a pipe inside inline code in a table still shows one extra backslash, because Markdown tables cannot express it exactly.

Codex found that the first version of the table pipe pattern was slow on very long runs of backslashes (2.3 seconds for 80,000 in Node). Each match now starts at the first backslash, which takes under 1 ms and gives the same result on 200,000 random texts. CodeQL reported no alerts for the pull request.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Pasted table cells with a backslash before a pipe stay in one cell, and pasted links with a javascript, data or vbscript address keep only their text in any letter case. The attachment patterns used when a record moves no longer carry an unneeded prefix that made them slow on unusual text. The paste test failed before the fix, the attachment rename now has a test, and CodeQL reports no findings on the change.
<!-- SECTION:FINAL_SUMMARY:END -->
