---
id: BACK-997
title: Open renamed task files at their current project path
status: Done
assignee:
  - '@codex'
created_date: '2026-12-14T21:58:06Z'
updated_date: '2026-12-14T22:16:12Z'
field_updated_at:
  status: '2026-12-14T22:16:12.979Z'
  content: '2026-12-14T22:16:12.979Z'
labels: []
dependencies: []
references:
  - core
  - git-operations
  - web-server
  - src/web/components/TaskFileViewer.tsx
modified_files:
  - src/test/server-project-files.test.ts
  - src/test/web-task-detail-deeplink.test.tsx
  - src/core/backlog.ts
  - src/server/project.ts
  - src/web/components/TaskFileViewer.tsx
  - src/guidelines/human-instructions/overview.md
type: bug
ordinal: 576000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
A developer following a file from a task still needs the file in the current checkout after a Git rename. In an embedded map the task kept the original file but opening it reported a missing file.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The live task viewer follows confirmed staged and committed Git renames in the selected project, displays the original and current paths with an arrow, and shows the current file. A file still at the original path opens normally.
- [x] #2 Copy path and Open in editor use the current file. The editor shortcut on the task row works before opening the viewer.
- [x] #3 Task files and their links keep the recorded path. Missing or ambiguous moves, disabled Git and paths outside the project keep the existing file checks and errors.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Reproduce opening a task after a real Git move in the existing server tests. Check a linked task in the browser.
2. Use the same Git lookup as task architecture only after an exact path is missing. Keep the existing project file validation for both reads and editor launches.
3. Display the path returned by the server alongside the recorded name when they differ. Check the viewer, copy and editor in the selected project, then run types, Biome, focused tests and review.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Reproduced a missing file in the embedded map. The project editor test returned 404 and the linked panel test showed only the old path before the change. Both now use the recorded path first. Only a missing relative path can fall back to a confirmed Git move. The same checkout restrictions apply on both reads, and editor launch happens once after resolution.
Verified the linked task UI with the compiled project server in an isolated checkout. The mock editor received CatalogGrid.tsx from the original task row and from the viewer. The copy action used the same current path. The visible path showed ProductCatalog.tsx → CatalogGrid.tsx, the URL kept ProductCatalog.tsx, and Back returned to the original row. All six task files remained byte-identical. A recreated file at the original path took precedence.
Types, Biome, 31 server and workspace tests and 61 DOM tests passed. Also checked a disabled Git configuration, a moved path leading outside the checkout, a binary file and an ambiguous reuse. Verified the compiled instructions. Code Hygiene led to a narrower mock and a named editor callback. The remaining warnings concern surrounding JSX and the existing mock route list.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Opening a missing task file follows a confirmed Git rename. The viewer shows both paths and uses the current file for copying and editing. The recorded task, its links and file search stay unchanged. Verified through the real project server, component tests and editor stand-in.
<!-- SECTION:FINAL_SUMMARY:END -->
