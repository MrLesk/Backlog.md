---
id: BACK-1172
title: Animate tasks that move to another status in the browser
status: Done
assignee:
  - '@claude'
created_date: '2026-12-27T18:35:25Z'
updated_date: '2026-12-27T18:54:03Z'
field_updated_at:
  status: '2026-12-27T18:53:18.911Z'
  content: '2026-12-27T18:54:03.494Z'
labels: []
dependencies: []
modified_files:
  - src/test/web-tasks-page.test.tsx
  - src/web/components/BoardColumn.tsx
  - src/web/components/MilestoneLanes.tsx
  - src/web/components/StatusMark.tsx
  - src/web/components/SuperprojectTasksView.tsx
  - src/web/components/TaskCard.tsx
  - src/web/components/TaskColumn.tsx
  - src/web/components/TaskList.tsx
  - src/web/components/TasksPage.tsx
  - src/web/components/WorkspaceBoard.tsx
  - src/web/styles/motion.css
  - src/web/components/TaskMotion.tsx
  - src/web/lib/task-motion.ts
type: feature
ordinal: 707000
workflow_history:
  - at: '2026-12-27T18:35:28Z'
    status: To Do
  - at: '2026-12-27T18:53:18Z'
    from: To Do
    status: Done
    checked: {ac: [1, 2, 3, 4, 5]}
  - at: '2026-12-27T18:54:03Z'
    checked: {dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
When an agent or another checkout changes the status of a task, the browser updates the Kanban and the task list at once: the card is gone from one column and stands in another. A person who watches the page does not see what moved.

Alex asked for a transition that looks as good as the motion of the Groma map: a pin travels there in a slight arc (850 ms), its badge turns over when the work is done, and a halo breathes around what matters.

It plays only for changes that arrive while the person does nothing. A change that the person makes in the page looks as before.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 While the page is idle, a task whose status changes in the background travels from its old place to its new one, on the Kanban (with and without milestone lanes, also of a workspace) and in the task list. The other cards and rows slide to their new places.
- [x] #2 A task that goes to a closed group of the list travels to the header of that group, and one that comes from there travels out of it. A task without a visible place at one end appears or disappears in place.
- [x] #3 Nothing plays right after a click, a key or a drop, in a hidden browser tab, or when the system asks for reduced motion. The page then updates as before.
- [x] #4 Many tasks that change at once, as after a branch switch, update without the motion.
- [x] #5 The motion never blocks the page: clicks, keys and scrolling work during it, and nothing of it stays behind.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. src/web/components/TaskMotion.tsx: a small class component around the board or the list. getSnapshotBeforeUpdate measures the cards before React changes the page and componentDidUpdate starts the motion, so every kind of refresh is covered without changes to the data flow.
2. src/web/lib/task-motion.ts: the motion itself, without React. It finds the cards and groups by data attributes, slides the neighbours, and moves a copy of the card in a fixed layer above the page, because a column cuts off what leaves it.
3. src/web/styles/motion.css: the halo and the status badge.
4. Mark the cards, rows, columns and list groups, and use TaskMotion on the Tasks page and on All tasks of a workspace.
5. Tests for the rules (idle, reduced motion, many changes), then check it in a real browser on film, in light and dark.
<!-- SECTION:PLAN:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
A task whose status changes in the background now travels to its new column or group. A copy of its card moves in a slight arc (850 ms, the curve and arc of the Groma pins), a badge on it turns from the old status to the new one, and a teal halo breathes once around the card after the landing. The other cards slide, and a column changes its height with them.

It works on the Kanban with and without milestone lanes, in the task list, and in both views of All tasks of a workspace. A task that goes to a closed group shrinks into the status mark of its header.

lib/task-motion.ts holds the motion and finds the page's parts by data attributes, which are listed at its top. TaskMotion.tsx connects it to React. No dependency and no setting was added.

It stays still for two seconds after a click, key, scroll or drag, in a hidden tab, with reduced motion, behind an open task, and when more than eight tasks change at once. Any of these actions ends a running flight.

Checked: full test suite, types and Biome; three new tests, each fails when its rule or marker is removed. In Chrome, frame by frame in light and dark: Kanban, lanes, list, workspace views, narrow window; and in real time: interrupted flights, leftovers, bulk changes. With 3,000 cards on one board the update takes about 0.4 s instead of 0.2 s.
<!-- SECTION:FINAL_SUMMARY:END -->
