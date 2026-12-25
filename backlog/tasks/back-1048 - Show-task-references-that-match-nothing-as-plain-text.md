---
id: BACK-1048
title: Show task references that match nothing as plain text
status: Done
assignee:
  - '@claude'
created_date: '2026-12-15T22:23:42Z'
updated_date: '2026-12-16T02:44:25Z'
field_updated_at:
  status: '2026-12-16T02:24:03.730Z'
  assignee: '2026-12-16T01:10:14.500Z'
  content: '2026-12-16T02:44:25.853Z'
labels: []
dependencies: []
references:
  - src/core/groma-references.ts
  - src/server/project.ts
modified_files:
  - src/test/web-groma-architecture.test.tsx
  - src/core/task-references.ts
  - src/core/groma-references.ts
  - src/server/project.ts
  - src/web/lib/api.ts
  - src/web/components/TaskFileList.tsx
  - src/web/components/TaskReferences.tsx
  - src/ui/task-viewer-with-search.ts
  - src/ui/components/task-architecture.ts
  - src/test/server-workspace.test.ts
  - src/web/components/TaskSession.tsx
type: bug
ordinal: 627000
workflow_history:
  - at: '2026-12-15T22:23:43Z'
    status: To Do
  - at: '2026-12-16T01:10:14Z'
    from: To Do
    status: In Progress
  - at: '2026-12-16T02:24:03Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3, 4], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
A task's References can hold context such as a title, a group ID or an unknown ID. In the browser, every such value becomes a file link, and opening it reports that the file is not in this checkout. Readers follow links that can never work, and the interfaces each decide on their own what a reference is. One shared rule should decide what a reference is: a URL, a record, a file, a Groma element, or text.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 A reference that is not a URL, record ID, Groma element or path reads as plain text in the browser, with no link and no Open in editor button.
- [x] #2 URLs, document and decision IDs, Groma element IDs and paths keep their current links, including renamed and missing files in the file viewer.
- [x] #3 An extensionless file that exists at the project root still opens as a file.
- [x] #4 The browser, the terminal UI and the browser server take the kind of each reference from one shared rule.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Add one browser-safe rule in src/core/task-references.ts: a reference is a URL, a saved Groma element, a document or decision ID, a path (has / or ., or names a file at the project root), or text. Kinds form one union so a later kind (Groma flow, BACK-1049) is added in this one place.
2. src/core/groma-references.ts: readTaskReferences reads what the checkout holds under the bare names (saved elements, extensionless root files) and classifies every reference with that rule; readGromaElements takes its ID test from the same module.
3. src/server/project.ts: the browser task detail carries resolvedReferences (the kind of every reference) in place of gromaReferences; BrowserTaskDetail type follows.
4. Browser: TaskReferences hands TaskFileList classified entries (server kinds; a value not read yet is classified without the checkout); TaskFileList only displays the kind. Text gets no link and no Open in editor button.
5. Terminal UI: the detail pane's URL colour and the Ctrl+G reader's URL filter take the URL test from the shared rule.
6. Tests: regression in web-groma-architecture.test.tsx (unknown word is plain text, the rest keep links), server-workspace.test.ts for the kinds incl. an extensionless root file.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
One rule: src/core/task-references.ts classifyTaskReference decides the kind of a reference (url, element, record, path, text). It reads nothing from disk, so the browser uses it too. readTaskReferences in src/core/groma-references.ts reads what the checkout holds under bare names (saved Groma elements, extensionless files at the project root) and classifies with that rule. The browser server's task detail carries resolvedReferences (one entry per reference) in place of gromaReferences. TaskReferences hands TaskFileList classified entries; a value the server has not read yet (create form, just added, static export) is classified without the checkout, so a bare name reads as text until the next read. TaskFileList only displays the kind. The terminal UI takes its URL test (detail colour, Ctrl+G reader filter) from the same module; it makes no links, and classifying elements there would need a checkout read on every selection.
Order of the rule: URL, saved element, document or decision ID, path (has / or ., or names a file at the project root), text. A new kind (Groma flow, BACK-1049) is added to the TaskReference union and to classifyTaskReference.

Known limit: an extensionless file at the project root that Git renamed or deleted (for example Makefile moved to build/Makefile) reads as text, because a bare name is a path only when it exists at the root. Following Git renames on every task detail read was ruled out in the scoping (scope-g-flows.md item A). A value with / or . stays a path when missing: the file viewer says it is not in this checkout and follows renames. The Ctrl+G architecture reader still follows such renames, as before.

Evidence: the extended browser test failed before the fix (the unmatched word was a fourth link, #file=). Mutations caught: dropping the root-file read fails the server test at Makefile; making text a file link fails the browser test. Live on a playground copy (source server port 6551, pid 85592, stopped by pid): ORB-1's complete-a-storefront-purchase is plain text; on STORE-1 saved-wishlist-drawer links to the map, src/App.tsx, Makefile and the missing src/old-name.ts open in the file viewer with Open in editor (Makefile shows its 2 lines, the missing path says it is not in this checkout), https://example.com/spec opens in a new tab, decision-1 links, the-wishlist-epic is plain text with no link and no editor button; a word added inline reads as text after the next read while the others keep their links.

Review round (cold review): links no longer flicker to text after a save. The save response was a plain task without resolvedReferences or recordState, so for about 100 ms after each save the browser classified references without the checkout and showed elements and root files as text. The browser server now builds the task detail in one function (taskDetail in src/server/project.ts) that both the read and the save answer with; the save builds it after the write, so a failed read is never reported as a rejected change, and leaves draft detection to the Draft status every saved draft carries. apiClient.updateTask returns that detail type. The only other consumer of the save response, the milestone board, ignores it. The server references test now saves through the browser API and expects the same kinds and record state as the read; it failed before the fix (no resolvedReferences) and passes after. Live check on a playground copy (port 6564, stopped): one save of STORE-1 answered 200 with resolvedReferences, and the element link stayed in all 723 frames over 6 s. Comments: the reference rule names the browser server and the browser as its users, the terminal colour comment says URLs differ from everything else, and root names are files or folders (behaviour unchanged).
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Task references that name nothing now read as plain text in the browser, with no link and no Open in editor button. One rule in core (src/core/task-references.ts) decides whether a reference is a URL, a saved Groma element, a document or decision ID, a path, or text; the browser server reads the checkout facts once (src/core/groma-references.ts) and sends the kind of every reference on the task detail, the browser only displays it, and the terminal UI takes its URL test from the same rule. Element IDs, paths (including missing and renamed ones), extensionless root files, record IDs and URLs keep their links. Known limit: an extensionless root file that Git renamed reads as text. Checks: type check, Biome, focused browser, server and terminal tests; the one full run (before the no-full-suite rule) had the 3 known update-nix failures and one workspace-list timeout under load 60 to 105, which passes alone in 6 s.
<!-- SECTION:FINAL_SUMMARY:END -->
