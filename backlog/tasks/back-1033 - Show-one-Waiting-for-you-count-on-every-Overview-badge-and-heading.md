---
id: BACK-1033
title: Show one Waiting for you count on every Overview badge and heading
status: To Do
assignee: []
created_date: '2026-12-15T22:23:18Z'
labels: []
dependencies: []
references:
  - src/core/overview.ts
  - src/ui/app-shell.ts
type: bug
ordinal: 612000
workflow_history:
  - at: '2026-12-15T22:23:19Z'
    status: To Do
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
A person checking what waits for them at the Orbit workspace root sees 5 on the terminal Overview tab, 16 in its heading, 15 in the browser heading, and in a project 2 on the tab and sidebar but 4 in the heading. Each surface adds questions, proposed decisions and drafts its own way, and the browser drops the root's own drafts. The maintainer decided drafts count (2026-12-14). Core should compute the count once and every Overview badge and heading should show it.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 At a workspace root, the terminal Overview tab badge, the terminal and non-interactive Overview headings and the browser workspace Overview heading show the same number, counting open questions, proposed decisions and drafts of every project including the root.
- [ ] #2 In a project, the terminal Overview badge, its Waiting figure, the browser Overview heading and the browser sidebar Overview badge show that project's same number.
- [ ] #3 Drafts tab badges in the terminal and the browser still count drafts only.
- [ ] #4 The browser workspace Overview lists the root's own drafts and that row opens the root's Drafts page.
- [ ] #5 The terminal workspace Overview frame title no longer puts the open-task total right after Waiting for You.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 bun run check:types passes when TypeScript touched
- [ ] #2 bun run check . passes when formatting/linting touched
- [ ] #3 bun test (or scoped test) passes
<!-- DOD:END -->
