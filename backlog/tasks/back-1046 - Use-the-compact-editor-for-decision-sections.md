---
id: BACK-1046
title: Use the compact editor for decision sections
status: To Do
assignee: []
created_date: '2026-12-15T22:23:39Z'
labels: []
dependencies: []
references:
  - src/web/components/DecisionEditor.tsx
type: enhancement
ordinal: 625000
workflow_history:
  - at: '2026-12-15T22:23:41Z'
    status: To Do
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Creating or editing a decision shows four full Markdown editors for Context, Decision, Consequences and Alternatives, each with its own attach and cursor-position footer and formatting toolbar, which pushes the form far down the page. The task form met the same pile-up and uses the compact editor. The decision form never got it.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The four decision sections show no attach and cursor-position footer
- [ ] #2 Each decision section has the formatting toggle the task sections have
- [ ] #3 Attaching files still works in each decision section
- [ ] #4 The new and edit decision forms behave the same
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 bun run check:types passes when TypeScript touched
- [ ] #2 bun run check . passes when formatting/linting touched
- [ ] #3 bun test (or scoped test) passes
<!-- DOD:END -->
