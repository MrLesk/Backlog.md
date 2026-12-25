---
id: BACK-933
title: Read linked Groma architecture from terminal task details
status: Done
assignee:
  - '@codex'
created_date: '2026-12-12T00:53:18Z'
updated_date: '2026-12-12T01:00:36Z'
labels: []
dependencies: []
references:
  - src/ui/task-viewer-with-search.ts
  - src/server/groma-plugin.ts
modified_files:
  - src/test/tui-app-shell.test.ts
  - src/types/groma.ts
  - src/web/lib/groma-links.ts
  - src/web/lib/api.ts
  - src/web/components/TaskFileList.tsx
  - src/server/groma-plugin.ts
  - src/server/project.ts
  - src/core/groma-references.ts
  - src/ui/components/task-architecture.ts
  - src/ui/board.ts
  - src/ui/task-viewer-with-search.ts
  - src/ui/components/help-popup.ts
type: enhancement
ordinal: 513000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Backlog task details show an element ID as ordinary text. A person working in Kanban or Tasks should be able to inspect the saved architecture in the selected project without leaving the terminal or installing another CLI.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Task details in Tasks and Kanban offer a keyboard and mouse action when the selected project has a saved map and the task has references or modified files. Closing the reader keeps the task selected.
- [x] #2 The reader shows matching local element IDs, names, descriptions and exact source owners without running Groma. Unknown references and URLs stay available on the task.
- [x] #3 Browser links retain their existing response and project scope. Tasks without a saved architecture still work normally.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Exercise both entry points in the existing terminal shell harness. The browser test proves ID resolution but the terminal currently has no way to inspect it. Check a hidden architecture directory and duplicate source evidence.
2. Share saved element reads between server and terminal. Match exact paths on demand in the terminal. Use Ctrl+G and clickable controls so existing navigation keys keep their meaning.
3. Exercise the compiled CLI in nested and map-free projects, verify the web response and run the relevant terminal, type, build and lint checks.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
The headless shell test first failed on the missing action, then passed for Tasks, Kanban, keyboard and mouse, including focus after closing. A clean build passed types, Biome, 18 shell and server tests, 7 browser tests in isolation and 11 interactive terminal tests. Checked the compiled CLI with Groma off PATH on a nested example with both kinds of link, a modified-files-only task and a copy without a map. An 80-column review moved the button to the detail border to preserve existing controls. Reviewed the response shape, directory scope and all changed lines with Code Hygiene.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Tasks and Kanban can read existing Groma elements and exact file owners with Ctrl+G or a click. Closing the reader returns to the task. The web API still sends only linked IDs and kinds.
<!-- SECTION:FINAL_SUMMARY:END -->
