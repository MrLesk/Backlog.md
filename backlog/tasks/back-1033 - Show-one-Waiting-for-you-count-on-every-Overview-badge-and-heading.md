---
id: BACK-1033
title: Show one Waiting for you count on every Overview badge and heading
status: Done
assignee:
  - '@codex'
created_date: '2026-12-15T22:23:18Z'
updated_date: '2026-12-16T07:54:57Z'
field_updated_at:
  status: '2026-12-16T07:50:28.111Z'
  assignee: '2026-12-16T07:48:19.752Z'
  content: '2026-12-16T07:54:57.416Z'
labels: []
dependencies: []
references:
  - src/core/overview.ts
  - src/ui/app-shell.ts
modified_files:
  - src/test/web-workspace-overview.test.tsx
  - src/core/overview.ts
  - src/ui/superproject-overview-model.ts
  - src/ui/app-shell.ts
  - src/ui/views/overview-view.ts
  - src/web/components/ProjectOverview.tsx
  - src/web/components/DomainRollupCard.tsx
  - src/web/components/WorkspaceOverview.tsx
  - src/web/components/Layout.tsx
  - src/test/web-project-overview.test.tsx
  - src/test/tui-app-shell.test.ts
type: bug
ordinal: 612000
workflow_history:
  - at: '2026-12-15T22:23:19Z'
    status: To Do
  - at: '2026-12-16T07:48:19Z'
    from: To Do
    status: In Progress
  - at: '2026-12-16T07:50:28Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3, 4, 5], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
A person checking what waits for them at the Orbit workspace root sees 5 on the terminal Overview tab, 16 in its heading, 15 in the browser heading, and in a project 2 on the tab and sidebar but 4 in the heading. Each surface adds questions, proposed decisions and drafts its own way, and the browser drops the root's own drafts. The maintainer decided drafts count (2026-12-14). Core should compute the count once and every Overview badge and heading should show it.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 At a workspace root, the terminal Overview tab badge, the terminal and non-interactive Overview headings and the browser workspace Overview heading show the same number, counting open questions, proposed decisions and drafts of every project including the root.
- [x] #2 In a project, the terminal Overview badge, its Waiting figure, the browser Overview heading and the browser sidebar Overview badge show that project's same number.
- [x] #3 Drafts tab badges in the terminal and the browser still count drafts only.
- [x] #4 The browser workspace Overview lists the root's own drafts and that row opens the root's Drafts page.
- [x] #5 The terminal workspace Overview frame title no longer puts the open-task total right after Waiting for You.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Use the shared waiting count across browser and terminal. Include every draft in the owning project and link root drafts to the root project.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Reproduced 8 instead of 12 on two projects and the root. Count each task with a question, proposal and individual draft, use the same terminal waiting rows for the badge, and link root drafts to /projects/@root/drafts. Types, Biome, 115 focused checks, 60 affected follow-up checks and hygiene passed.

The 80-column terminal resize check has one proposal and one draft. Verified both contribute to Waiting while Drafts stays at one. All 34 shell checks passed.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Reproduced 8 instead of 12 on two projects and the root. Count each task with a question, proposal and individual draft, use the same terminal waiting rows for the badge, and link root drafts to /projects/@root/drafts. Types, Biome, 115 focused checks, 60 affected follow-up checks and hygiene passed.
<!-- SECTION:FINAL_SUMMARY:END -->
