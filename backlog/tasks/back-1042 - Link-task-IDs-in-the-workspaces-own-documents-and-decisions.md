---
id: BACK-1042
title: Link task IDs in the workspace's own documents and decisions
status: Done
assignee:
  - '@claude'
created_date: '2026-12-15T22:23:33Z'
updated_date: '2026-12-16T02:20:48Z'
field_updated_at:
  status: '2026-12-16T01:07:33.079Z'
  assignee: '2026-12-16T00:47:46.002Z'
  content: '2026-12-16T02:20:48.008Z'
labels: []
dependencies: []
references:
  - src/web/components/WorkspaceRecords.tsx
modified_files:
  - src/test/web-records-2-0.test.tsx
  - src/web/lib/task-links.ts
  - src/web/lib/record-panel.ts
  - src/web/components/MermaidMarkdown.tsx
  - src/web/components/MarkdownEditor.tsx
  - src/web/components/WorkspaceRecords.tsx
type: bug
ordinal: 621000
workflow_history:
  - at: '2026-12-15T22:23:35Z'
    status: To Do
  - at: '2026-12-16T00:47:46Z'
    from: To Do
    status: In Progress
  - at: '2026-12-16T01:07:33Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3, 4, 5], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
A workspace root document that mentions [[ORB-1]] or ORB-1 shows plain text, and a parent project's documents do not link their own task IDs either, because those pages are given no tasks to link. In a project, the same text links to the task. People write these documents to tie workspace decisions to the work they govern, so the link matters.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 A task ID of the workspace root in a root document or decision is a link that opens that task
- [x] #2 A parent project's task ID in its own document or decision is a link that opens that task
- [x] #3 Hover cards and Cmd or Ctrl click on these links lead to the same task page
- [x] #4 Opening these pages creates no backlog folder in the root or parent project
- [x] #5 A test covers a linked root task ID in a root document
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. WorkspaceRecords: when the owner of the records (the parent project, or the workspace root "." when it is a Backlog project) is a workspace project, read its tasks with the Overview's read (ApiClient.fetchProjectOverview, /projects/<owner>/api/overview?records=true, measured to create no backlog folders) together with the record index, and give them to TaskIdIndexProvider instead of tasks={[]}. Never read /api/tasks.
2. One target rule in lib/task-links.ts: taskPageHref(task, projectId, workspaceRecords), the full address of the task's page; on workspace records pages it names the owning project (projectId or "."), the address the Overview rows already use.
3. MermaidMarkdown MarkdownLink: on workspace records pages a task ID renders as a plain <a href={taskPageHref(...)}> that leaves the records router (it has no task routes or task panel); elsewhere TaskLink as before.
4. record-panel.ts: resolveRecordFromIndices and listAllLinkableRecords build task hrefs with taskPageHref, so hover cards and editor Cmd/Ctrl click lead to the same page. MarkdownEditor hover card hides "Open in side panel" for a task on a records page (no task panel there); "Open in new tab" stays.
5. Test: mount WorkspaceRecords for a root document (and a parent project document) with [[ORB-1]], assert the link target, that a plain click is left to the browser, and that no /api/tasks request is made.
6. Prove AC #4 in a throwaway workspace with the source server: open root and parent doc/decision pages, diff the folder list. Browser check of links, hover card and Cmd-click.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Implemented as planned. Choices: the task link rule lives in taskPageHref (lib/task-links.ts) and serves the Markdown link, the editor hover card and the editor Cmd/Ctrl click (record-panel.ts). On records pages the Markdown task link is a plain <a> that loads the task page; TaskLink stays for routers with task routes, as RecordPage already does. The hover card hides "Open in side panel" for a task on a records page, because that router has no task panel; documents and decisions keep it.

Data: WorkspaceRecords reads the owner's tasks with ApiClient.fetchProjectOverview (/projects/<owner>/api/overview?records=true) in the same refresh as the record index, only when the owner is among the workspace's projects (the root is only when it has a Backlog config). The read refreshes with record events, not with task events: a task created while a document is open links after the next record change or a reload.

AC #4 evidence: throwaway copy of the playground with the root and commerce reduced to the config-only shape, source server on port 6547 (pid 46638, stopped). Opening /workspace/documentation/1 (read and edit), /workspace/decisions/1 and /projects/commerce/decisions/1 left the backlog folder list of both unchanged; the page made no /api/tasks request.

Out of scope, pre-existing (RecordPage.tsx and DecisionPageLayout.tsx assume the owner is "." whenever workspaceRecords): on a parent project's records page the "Referenced by" task backlink and the decision source-question link point to /projects/@root/...; seen live: commerce decision-1 backlink to COM-1 opens the root task list.

Review round (2026-12-16): the test's fetch stub now answers each project's Overview read with that project's own tasks, so the commerce page must link COM-1 and leave the root's ORB-1 unlinked; a root without its own Backlog project makes no read of the root's Overview and still shows its document. Each openDocument call loads a fresh page because WorkspaceProvider reads its root name only when it mounts. The test compares link addresses, never DOM elements: a failed comparison of jsdom elements never finishes printing, which made the first version of this round hang. Both new checks fail when the read uses the root's tasks on the commerce page, or reads the root without a root project. Rebased onto origin/main 3209f4a8.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Task IDs of the owning project now link in the workspace's own documents and decisions and in a parent project's records. WorkspaceRecords reads the owner's tasks with the Overview's read (/projects/<owner>/api/overview?records=true), never /api/tasks, and only when the owner is a workspace project. One rule, taskPageHref in lib/task-links.ts, gives the task page address (/projects/@root/... or /projects/<parent>/..., the address the Overview rows use); the Markdown link (a plain link that leaves the records router), the editor hover card and the editor Cmd/Ctrl click all use it. The hover card drops "Open in side panel" for a task on a records page, which has no task panel.

Verification: new test in src/test/web-records-2-0.test.tsx (root and parent documents, plain click left to the browser, editor href and hover card, no /api/tasks); it failed before the fix with plain text. Live check in a throwaway workspace on the source server: links on the root doc, root decision and commerce decision open ORB-1 and COM-1; hover card and editor href match; no backlog folder created by these pages. bun run check:types and bun run check . pass; full suite 1934 pass, 3 known local failures in scripts/update-nix.test.cjs.

Limits and follow-ups: tasks refresh with record events, not task events. Pre-existing, not changed (RecordPage.tsx, DecisionPageLayout.tsx): on a parent project's records page the "Referenced by" task backlink and the source-question link point to the root.
<!-- SECTION:FINAL_SUMMARY:END -->
