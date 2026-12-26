---
id: BACK-1151
title: Keep document and decision links on their own project
status: Done
assignee:
  - '@claude'
created_date: '2026-12-26T12:05:46Z'
updated_date: '2026-12-26T15:57:39Z'
field_updated_at:
  status: '2026-12-26T13:08:07.571Z'
  content: '2026-12-26T15:57:39.962Z'
labels: []
dependencies: []
references:
  - src/core/backlog.ts
  - src/core/workspace-links.ts
modified_files:
  - src/core/backlog.ts
  - src/core/record-backlinks.ts
  - src/core/task-detail.ts
  - src/core/workspace-links.ts
  - src/core/workspace-records.ts
  - src/server/index.ts
  - src/test/server-workspace-records.test.ts
  - src/test/web-records-2-0.test.tsx
  - src/test/workspace-records.test.ts
  - src/utils/record-reference.ts
  - src/utils/task-links.ts
  - src/web/components/MermaidMarkdown.tsx
  - src/web/components/RecordPage.tsx
  - src/web/components/RecordProjects.tsx
  - src/web/contexts/WorkspaceContext.tsx
  - src/cli.ts
  - src/core/superproject-queries.ts
  - src/web/components/markdown-editor/codemirror-setup.ts
  - src/test/web-markdown-editor-and-panel.test.tsx
priority: high
type: bug
ordinal: 698000
workflow_history:
  - at: '2026-12-26T12:05:55Z'
    status: In Progress
  - at: '2026-12-26T13:08:07Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3, 4], dod: [1, 2, 3]}
  - at: '2026-12-26T14:35:42Z'
    checked: {ac: [4]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
A task can link a document or decision of another project in the workspace, for example `web::doc-1`. The link stores only the folder name of the project. When the project `web` is missing, another project with the same folder name, for example `shop/web`, takes this name. The link then shows a document that nobody linked. Deleting this document removes the link from the task, and promoting a decision of `shop/web` changes the link to that decision. When `web` is back, the link stays wrong.

A project has the same problem with the shared records of its workspace. A task of `web` can link the shared document `.::doc-1`. When somebody deletes the project's own `doc-1` inside the project folder, the link to the shared document disappears as well. The same happens in the workspace with `--project shop` when `shop` has projects of its own.

Version 2.0.6 has these problems.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 While a project is missing, a link to one of its documents or decisions never shows, opens or lists a record of another project with the same folder name, in the command line, the terminal and the browser
- [x] #2 Deleting a document or decision never changes a link to a record of another project, also when the command runs inside the project folder
- [x] #3 While the name of a project belongs to a missing project, promoting or demoting its records is refused before any change, and the message says what to do
- [x] #4 In all other cases, links, backlinks, delete, promote and demote work as before
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Add the rule to `src/utils/record-reference.ts`: the name in a link means the first project in the workspace list with this ID, also while that project cannot be read.
2. `Core.recordWorkspace()` answers two questions separately: which projects to search for links, and which project a name in a link means. Each project says which name it has in links, or that it has none. All callers use the lookup by name, so a link never reaches a later project.
3. A delete knows whether it cleans the project of the record or another project. In another project only entries with the name of the record's project count. A project that was opened on its own has no name, so `.::doc-1` stays.
4. On the command line, `--project shop` reads names from the workspace where the command runs, also when `shop` has projects of its own. The browser and the terminal views stay as they are.
5. Promote and demote refuse a project without a name in links before any change, also from the browser.
6. The browser shows a link as text when the project that the name means cannot be opened. It uses the same rule with the project list from the server. The Markdown editor does not link an ID that has a project name.
7. Extend the workspace, server and browser tests, show that they fail without the fix, and try the built program with the reproduction scripts.
<!-- SECTION:PLAN:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
**What was wrong**

A link such as `web::doc-1` stores only the folder name of a project. While the first project with this name could not be read, a later project with the same folder name was found under it. The task then showed the title of a document that nobody linked, the browser opened this document, a delete removed the link, and a promote changed it.

The name `.` means the workspace root. Two kinds of projects used it for themselves: a project that was opened in its own folder, and a project with projects of its own that `--project` named. So a delete of their own `doc-1` also removed the link `.::doc-1` to the shared document.

**What holds now**

- The project name in a link to a document or decision belongs to the first project in the workspace list that has it, also while this project cannot be read. The rule is written once, in `findProjectByLinkName` (`src/utils/record-reference.ts`). The core and the browser use it.
- `Core.recordWorkspace()` answers two questions separately. `projects` has every readable project, to search all of them for links. `byLinkName` finds the project that a name in a link means.
- A project has a `linkName` only inside a workspace, and only when the name belongs to it. Without it, the name is `undefined`, and only entries without `project::` name its records.
- On the command line, names come from the workspace where the command runs. With `--project shop` this is also true when `shop` has projects of its own: a delete there keeps `.::doc-1` and removes `shop::doc-1` from all projects.
- A link to a missing project stays as it is. The command line, the terminal and the browser show it as text without a title, and it is not listed as a backlink. The Markdown editor in the browser no longer links the ID in `web::doc-1` to the project's own record.
- The project list in the browser no longer gives a project that cannot be opened the name of another project with the same folder name.
- The links of the later project still work. They are listed as backlinks, and a move or a delete updates them.
- Promote and demote refuse a project whose name belongs to another project, before they change anything. The message names both folders and says what to do. The browser shows the same message.

**Limits**

- When the missing project is taken out of the workspace list, its name is free, and links with this name lead to the later project. The same happens when a nested workspace cannot be read, because its projects are then not in the list.
- A project with a broken configuration keeps its name, like a missing one. An old entry of a project that was moved keeps it too. Until the old entry is removed, links to the moved project are text, and its answered questions do not show their shared decision.
- While the first project is missing, `--project web` still means this project. The later one can be selected by its project name or by its path, but not by the path `./web`. The terminal view opens the missing folder instead of the later project. Both were like this before and are not changed here.
- A nested workspace that is opened on its own is the root `.` of its own workspace. It cannot know that an outer workspace exists. The browser and most terminal views open `shop` in the same way with `--project shop`, so a delete there still removes `.::doc-1`, as before. The board uses the names of the outer workspace.
- A delete inside a project folder does not know the name of the project in the workspace. As before, it leaves entries such as `web::doc-1`.
<!-- SECTION:FINAL_SUMMARY:END -->
