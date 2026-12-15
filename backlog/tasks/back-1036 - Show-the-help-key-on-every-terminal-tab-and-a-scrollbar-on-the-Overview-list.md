---
id: BACK-1036
title: Show the help key on every terminal tab and a scrollbar on the Overview list
status: To Do
assignee: []
created_date: '2026-12-15T22:23:23Z'
labels: []
dependencies: []
references:
  - src/ui/views/overview-view.ts
  - src/ui/views/milestones-view.ts
type: bug
ordinal: 615000
workflow_history:
  - at: '2026-12-15T22:23:24Z'
    status: To Do
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Below 123 columns the top bar drops [Ctrl+P] and [?], and seven tabs (workspace Overview, Milestones, Drafts, Docs, ADRs, Stats, Settings) do not list [?]Help in their footer, so a person in an 80-column terminal cannot see how to get help. At 80x24 the workspace Overview pushes its project rows below the fold with no scrollbar, unlike Docs, ADRs and Settings.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Every terminal tab's footer lists [?]Help, at workspace and project scope.
- [ ] #2 Pressing ? on each of those tabs opens the keyboard shortcuts.
- [ ] #3 The workspace and project Overview lists show a scrollbar when their rows do not fit, like the Docs list.
- [ ] #4 Footers stay readable at 80x24.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 bun run check:types passes when TypeScript touched
- [ ] #2 bun run check . passes when formatting/linting touched
- [ ] #3 bun test (or scoped test) passes
<!-- DOD:END -->
