---
id: BACK-1017
title: Name the group of tasks that wait on dependencies "Blocked" in All tasks
status: Done
assignee:
  - '@claude'
created_date: '2026-12-15T21:52:33Z'
updated_date: '2026-12-16T01:16:26Z'
field_updated_at:
  status: '2026-12-16T01:16:26.726Z'
  assignee: '2026-12-16T01:14:06.414Z'
  content: '2026-12-16T01:16:26.726Z'
labels: []
dependencies: []
references:
  - src/web/components/SuperprojectTasksView.tsx
modified_files:
  - src/web/components/SuperprojectTasksView.tsx
  - src/web/i18n/locales/en.ts
  - src/web/i18n/locales/de.ts
  - src/web/i18n/locales/es.ts
  - src/web/i18n/locales/fr.ts
  - src/web/i18n/locales/it.ts
  - src/web/i18n/locales/ja.ts
  - src/web/i18n/locales/ko.ts
  - src/web/i18n/locales/pt-BR.ts
  - src/web/i18n/locales/zh-CN.ts
type: enhancement
ordinal: 596000
workflow_history:
  - at: '2026-12-15T21:52:34Z'
    status: To Do
  - at: '2026-12-16T01:14:06Z'
    from: To Do
    status: In Progress
  - at: '2026-12-16T01:16:26Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The workspace "All tasks" list groups open tasks into "In progress", "Ready up next" and "Backlog". The "Backlog" group holds the unstarted tasks that are not ready, which in practice means tasks waiting on a dependency. Everywhere else the product calls these tasks blocked. "Backlog" is also the product's name, so the heading tells the reader nothing about why the tasks are there.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 In "All tasks", the group of unstarted tasks that are not ready is headed "Blocked".
- [x] #2 Every shipped language shows its own word for "Blocked" for this heading.
- [x] #3 Which tasks appear in each group, and their order, do not change.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. The heading comes from the i18n key superproject.stageBacklog, used only by SuperprojectTasksView for the stage "backlog" (open, not in progress, not ready).
2. Rename the key to superproject.stageBlocked and the stage value to "blocked", so the code says what the heading says. The rule that puts a task in the group stays as it is.
3. Give every shipped locale its plural word for blocked tasks, the same word its stats.blocked label already uses.
4. The terminal UI and CLI have no All tasks grouping; their word for these tasks is already "Blocked" (statistics), so nothing changes there.
5. Verify: check:types, bun run check ., focused web tests, and the All tasks page in the browser on a playground copy, comparing group members and order with a capture taken before the change.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Where the heading comes from: SuperprojectTasksView puts an open task that is not in an in-between status and not ready into the group, and labels it with the i18n key superproject.stageBacklog. Nothing else uses that key. I renamed it to superproject.stageBlocked and the stage value from "backlog" to "blocked", so the code says what the heading says. The rule that picks the group's tasks is unchanged. Every locale is typed against en.ts, so a missing key fails the type check.

Words: each locale uses the plural word its stats.blocked label already uses for blocked tasks: Blocked, Blockiert, Bloqueadas, Bloquées, Bloccate, ブロック中, 차단됨, Bloqueadas (pt-BR), 受阻.

Terminal UI and CLI: neither has this All tasks grouping. Their word for these tasks is already Blocked, in terminal statistics. The CLI task flow and the web Flow layout label later-step tasks "Waiting"; that is a per-task label in the step view, not this group, so it is unchanged.

Verification on a scratch copy of backlog-groma-playground, web server on port 6517:
- Before the change, All tasks listed In progress (6): ORB-1, COM-1, STORE-3, CHK-3, AUTH-2, BILL-2; Ready up next (5): STORE-1, STORE-3.1, CHK-1, PLAT-1, DATA-2; Backlog (2): STORE-4, BILL-3; Completed (5): STORE-2, CHK-2, AUTH-1, BILL-1, DATA-1.
- After the change, every group has the same tasks in the same order in all nine languages. Only the heading changed: Blocked (2): STORE-4, BILL-3. Both are To Do and depend on an unfinished task.
- bun run check:types and bun run check . pass. Focused web tests pass: web-workspace-overview (5), web-project-overview and web-ui-library (4).

Limitation, unchanged membership: a task whose status is not one of the configured statuses also lands in this group, because it is open, not in an in-between status and never ready. It now shows under Blocked.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
In All tasks, the group of open tasks that are neither in progress nor ready is now headed "Blocked" instead of "Backlog". Each shipped language uses the plural word it already uses for blocked tasks in statistics. The i18n key and the internal stage are renamed to blocked so the code matches the heading. The rule that picks each group's tasks is unchanged.

Verified in the browser on a playground copy: in all nine languages every group kept the same tasks in the same order as before the change, and only this heading changed. Type check, Biome and the focused web tests pass.

Terminal UI and CLI have no such group, so nothing changed there. Their statistics already say Blocked. A task with a status that is not configured still falls into this group; see the notes.
<!-- SECTION:FINAL_SUMMARY:END -->
