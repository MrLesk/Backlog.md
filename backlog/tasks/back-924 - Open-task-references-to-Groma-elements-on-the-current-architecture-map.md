---
id: BACK-924
title: Open task references to Groma elements on the current architecture map
status: Done
assignee:
  - '@codex'
created_date: '2026-12-11T22:20:27Z'
updated_date: '2026-12-11T22:29:34Z'
labels: []
dependencies: []
references:
  - src/web/components/TaskFileList.tsx
  - src/web/components/ArchitecturePage.tsx
  - src/server/groma-plugin.ts
modified_files:
  - src/test/server-workspace.test.ts
  - src/test/web-groma-architecture.test.tsx
  - src/web/lib/groma-links.ts
  - src/server/groma-plugin.ts
  - src/server/project.ts
  - src/web/lib/api.ts
  - src/web/components/TaskDetails.tsx
  - src/web/components/ui/icons.tsx
  - src/web/components/TaskFileList.tsx
  - src/web/components/ArchitecturePage.tsx
  - src/cli.ts
  - README.md
type: feature
ordinal: 504000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
A task can reference an exact Groma element ID before any source file exists. Backlog treats that ID as a file, so a reader cannot reach the planned component from the task or return from its pin.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 In a live task, an exact Groma element ID opens that element in the correct project. Source files still open in the file viewer and URLs keep their normal behavior.
- [x] #2 Verify the round trip from a task to its draft component and back through its pin on the full workspace map, a nested map and a single project.
- [x] #3 When the CLI is missing, following an architecture reference offers installation without affecting task and file access. The original selection survives setup.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Extend the workspace server test and the embedded map tests. File links and installation already have separate paths, but no test follows an element reference from a task into the map.
2. On the existing task detail read, match exact reference IDs against the owning project’s Groma Markdown. Keep this optional and independent of the Groma executable. Leave task storage, file paths and URLs alone.
3. Render a map link for each confirmed element. Use the existing Groma selection URL for the active workspace, nested map or project. Keep the target when the installation prompt or task panel opens.
4. Verify with a draft component, a file, and a return through the task pin at all three levels. Exercise the missing CLI path without installing software. Run types, lint, focused tests and a build.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
The server test first found no element metadata. The browser test showed an editor action for a draft component. Both passed after checking the project’s saved C4 IDs and using map links only for confirmed references. Browser testing also exposed a nested project URL using a tree path and a lost selection after opening a pin. Groma mounts projects by key and accepts a view message to restore the selection.

In the browser, STORE-1 opened the Saved Wishlist Drawer draft and its pin reopened the correct task on the workspace, Commerce, mounted Storefront Web and standalone Storefront Web maps. Closing the task, following the same reference again and reloading the map restored the draft. With the CLI disabled, the install prompt appeared and src/App.tsx still opened. A simulated availability change verified the original selection after Check again. No global installation was performed.

A clean build passed types, Biome, 9 server tests and 59 browser tests. Checked the compiled CLI help, the README command in a temporary project and the changed lines with Code Hygiene.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Exact Groma element IDs in live task references open the right map and keep the selection when a task panel closes. Missing Groma opens the existing install prompt. File paths and URLs keep their original behavior. Verified across four browser contexts and 68 focused tests.
<!-- SECTION:FINAL_SUMMARY:END -->
