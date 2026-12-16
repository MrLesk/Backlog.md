---
id: BACK-1067
title: >-
  Point a parent project's record backlinks and source-question links at its own
  tasks
status: To Do
assignee: []
created_date: '2026-12-16T01:23:25Z'
labels: []
dependencies:
  - BACK-1042
references:
  - src/web/components/RecordPage.tsx
  - src/web/components/DecisionPageLayout.tsx
  - src/web/lib/task-links.ts
type: bug
ordinal: 646000
workflow_history:
  - at: '2026-12-16T01:23:34Z'
    status: To Do
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
On a parent project's records page in the browser, such as /projects/commerce/decisions/1, two links assume the workspace root owns the task. The "Referenced by" link for COM-1 opens /projects/@root/tasks/COM-1 and shows "Task COM-1 was not found". A decision promoted from a question in COM-1 shows its source question as .::COM-1#q1 and links to the root. Both links build their own address with a fixed /tasks layout, while task IDs in the record's text use taskPageHref (src/web/lib/task-links.ts) since BACK-1042. RecordPage.tsx also holds another agent's open web work; start after that work has landed.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 On a parent project's records page, the "Referenced by" link of a task in that project opens that task.
- [ ] #2 A decision promoted from a question in a parent project's task names that project in its source question and opens that question.
- [ ] #3 Both links follow the same address rule as task IDs in the record's text, including the remembered tasks layout.
- [ ] #4 Root records pages and single-project pages keep their current links.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 bun run check:types passes when TypeScript touched
- [ ] #2 bun run check . passes when formatting/linting touched
- [ ] #3 bun test (or scoped test) passes
<!-- DOD:END -->
