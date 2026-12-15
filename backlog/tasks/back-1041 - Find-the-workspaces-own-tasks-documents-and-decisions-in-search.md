---
id: BACK-1041
title: Find the workspace's own tasks, documents and decisions in search
status: To Do
assignee: []
created_date: '2026-12-15T22:23:31Z'
labels: []
dependencies: []
references:
  - src/web/components/SearchDialog.tsx
  - src/web/hooks/useProjectSearches.ts
type: bug
ordinal: 620000
workflow_history:
  - at: '2026-12-15T22:23:33Z'
    status: To Do
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
In a workspace, the search dialog searches every mounted project but not the workspace root, so a search for ORB-1 lists STORE-1 first and Enter opens the wrong task. BACK-869 left the root out because a search could fetch and create folders before BACK-870. A measurement on current main shows a root search fetches and creates folders exactly as the root read the workspace already makes on every page, so the reason no longer holds.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 At a workspace, the search dialog lists matching tasks, documents and decisions owned by the workspace root
- [ ] #2 On the workspace's pages, the root's results come first and Enter on ORB-1 opens ORB-1
- [ ] #3 A root document or decision result opens its workspace page and a root task result opens that task
- [ ] #4 A search creates no folder and runs no fetch beyond what opening the workspace already does
- [ ] #5 Tests cover a root task and a root document result
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 bun run check:types passes when TypeScript touched
- [ ] #2 bun run check . passes when formatting/linting touched
- [ ] #3 bun test (or scoped test) passes
<!-- DOD:END -->
