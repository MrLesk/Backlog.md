---
id: BACK-1058
title: >-
  Create a new decision in the project the workspace Decisions page is filtered
  to
status: To Do
assignee: []
created_date: '2026-12-15T22:31:18Z'
labels: []
dependencies: []
references:
  - src/web/components/DecisionLog.tsx
type: bug
ordinal: 637000
workflow_history:
  - at: '2026-12-15T22:31:20Z'
    status: To Do
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
On the workspace Decisions page a person filters the log to one project, such as Storefront Web, and clicks New decision. The link always opens the workspace's own new-decision page, so the decision is created in the workspace instead of the project the person is looking at. The breadcrumb says Workspace, but this is the one place where a beginner can easily create a record in the wrong owner.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 With the workspace Decisions page filtered to one project, New decision creates the decision in that project.
- [ ] #2 Without a project filter, New decision creates a workspace decision, as today.
- [ ] #3 The new-decision page names the project the decision will be created in.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 bun run check:types passes when TypeScript touched
- [ ] #2 bun run check . passes when formatting/linting touched
- [ ] #3 bun test (or scoped test) passes
<!-- DOD:END -->
