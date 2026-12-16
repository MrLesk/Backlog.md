---
id: BACK-1049
title: Open Groma flows named in task references
status: Done
assignee:
  - '@claude'
created_date: '2026-12-15T22:23:43Z'
updated_date: '2026-12-16T07:42:58Z'
field_updated_at:
  status: '2026-12-16T02:35:56.381Z'
  assignee: '2026-12-16T02:28:38.310Z'
  content: '2026-12-16T07:42:58.483Z'
labels: []
dependencies:
  - BACK-1048
references:
  - src/core/groma-references.ts
  - src/types/groma.ts
modified_files:
  - src/core/task-references.ts
  - src/types/groma.ts
  - src/core/groma-references.ts
  - src/web/lib/groma-links.ts
  - src/web/components/ArchitecturePage.tsx
  - src/web/components/TaskFileList.tsx
  - src/ui/components/task-architecture.ts
  - src/cli.ts
  - src/guidelines/cli-instructions/task-creation.md
  - src/guidelines/human-instructions/authoring.md
  - src/guidelines/human-instructions/overview.md
  - src/test/server-workspace.test.ts
  - src/test/tui-app-shell.test.ts
  - src/test/web-groma-architecture.test.tsx
type: feature
ordinal: 628000
workflow_history:
  - at: '2026-12-15T22:23:45Z'
    status: To Do
  - at: '2026-12-16T02:28:38Z'
    from: To Do
    status: In Progress
  - at: '2026-12-16T02:35:56Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3, 4], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
A task can name a Groma flow, such as the end-to-end checkout, as the work's scope. Backlog only recognises elements, so the flow ID is a dead link in the browser and the terminal reader says nothing matches. People planning cross-project work should get from the task to the flow walkthrough. Help and guides say references are URLs, paths or element IDs.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 In the browser, a reference to a saved Groma flow opens the architecture map with that flow's walkthrough, for a root task and for a task in a child project.
- [x] #2 The terminal Architecture reader shows a referenced flow with its title, ID and steps.
- [x] #3 Tasks that already reference a flow ID open it without any change to the task.
- [x] #4 task create and task edit help, and the shipped task creation and authoring guides, say a reference can be a Groma flow ID.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Core rule: src/core/task-references.ts gains the flow kind; SavedNames lists the saved flow IDs; a bare name that names a saved flow is a flow (checked with elements, before records and paths).
2. Core read: src/core/groma-references.ts readGromaFlows reads groma/flows/<id>.md (Groma stores a flow only there) for each bare-name reference, keeping title, description and the Markdown body with its steps; readTaskReferences passes the flow IDs to the rule. GROMA_FLOW_TYPE in src/types/groma.ts.
3. Browser: a flow reference links to the map of the project that owns the task: in the router when that is the map in view (project page, or the Overview of its own scope), otherwise a page load of /projects/<owner>/architecture?flow=<id>. The map selection forwarded to Groma (renamed from gromaElementSearch) passes flow through.
4. Terminal: the Ctrl+G reader shows each referenced flow first: title, flow · ID, description and its steps.
5. Help for task create --ref and task edit --add-ref, task-creation.md, authoring.md and overview.md say a reference can be a Groma flow ID.
6. Tests: server kinds (flow in its project, text elsewhere), browser links and map selection for a root and a child task, terminal reader. Live check on a playground copy. Record the reference format for Groma TASK-744 in the notes.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Reference format (for Groma TASK-744): a task names a flow by its local ID, the flow's groma.id, which is also its file name: groma/flows/<id>.md (or .groma/flows/<id>.md). The ID is stored in the task's References relative to the project that owns the task, with no project:: prefix, exactly like element IDs. A reference is a flow only when that file exists in the task's own project with type: Groma Flow and a matching groma.id; elements and flows share one ID space, and an element match wins if both ever existed.

Design: classifyTaskReference in src/core/task-references.ts stays the one rule. It gains the flow kind; readTaskReferences reads the named flow files (no scan) and passes their IDs. The browser and the terminal only display the kind.

Browser target: a flow opens on the map of the project that owns the task, because the combined map can leave out a child project's flows. flowLink in src/web/lib/groma-links.ts keeps the link in the router when that map is the one the page shows (a project page, or the Overview of the task's own scope) and otherwise loads /projects/<owner>/architecture?flow=<id> as a new page, since each map page has its own router. gromaElementSearch became gromaMapSelection because it now forwards flow= as well as element selections.

Terminal: the Ctrl+G reader lists referenced flows first, with title, flow · ID, description and the flow body; the body's headings move one level down so its Steps sit under the flow's title.

Evidence: focused tests pass (non-DOM: server-workspace, tui-app-shell, agent-instructions, cli-draft-edit, cli-task-delete, 124 pass, 1 environment skip; DOM: web-groma-architecture, web-records-2-0, web-task-detail-deeplink, web-task-details-unsaved-navigation, web-duplicate-id-repair, 105 pass). Mutations caught: server without flows, flow link always in the router, map selection without flow, reader without flows, reader without nested headings. Live check on a playground copy (port 6563, stopped): ORB-1, unchanged, opens complete-a-storefront-purchase with its walkthrough from its project page and from the workspace Overview; STORE-2 opens place-an-order-from-the-cart on Storefront Web's own map from the Overview (page load) and from its project page (in the router).

Rebased onto the BACK-1048 review round (5d337cf8). The save response is now the same task detail as a read, so flow references also stay links after a save: the server references test saves through the browser API and expects the same kinds, the flow included. Rechecked after the rebase: type check, Biome, non-DOM tests (136 pass, 1 environment skip) and DOM tests (105 pass).

Integration review reproduced the terminal cutting off action names on long endpoint links. Display the link labels in the first two cells before table sizing. The realistic regression now passes. The iframe keeps both the flow selection and the Backlog search flag. Verified 58 terminal, workspace and map tests, types and Biome.

Final review simplified label rendering for mixed Markdown and plain-text endpoint cells. Types, Biome, 53 workspace and terminal checks passed.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
A task reference may now name a saved Groma flow. The shared reference rule gains a flow kind, read from the flow's own file in the task's project. In the browser the reference links to that flow's walkthrough on the owning project's map: in place when that map is the one shown, otherwise as a page load of the project's architecture page. The terminal Ctrl+G reader shows each referenced flow with its title, ID, description and steps. task create --ref and task edit --add-ref help, the task creation guide, the authoring guide and the overview guide mention flow IDs. Existing references to flow IDs work unchanged. The reference format for Groma TASK-744 is in the notes.
<!-- SECTION:FINAL_SUMMARY:END -->
