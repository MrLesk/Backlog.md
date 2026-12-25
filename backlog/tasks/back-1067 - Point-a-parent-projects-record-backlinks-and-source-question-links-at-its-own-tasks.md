---
id: BACK-1067
title: >-
  Point a parent project's record backlinks and source-question links at its own
  tasks
status: Done
assignee:
  - '@codex'
created_date: '2026-12-16T01:23:25Z'
updated_date: '2026-12-16T08:08:45Z'
field_updated_at:
  status: '2026-12-16T08:08:45.396Z'
  assignee: '2026-12-16T08:07:24.856Z'
  content: '2026-12-16T08:08:45.396Z'
labels: []
dependencies:
  - BACK-1042
references:
  - src/web/components/RecordPage.tsx
  - src/web/components/DecisionPageLayout.tsx
  - src/web/lib/task-links.ts
modified_files:
  - src/test/web-records-2-0.test.tsx
  - src/web/lib/task-links.ts
  - src/web/components/RecordPage.tsx
  - src/web/components/DecisionPageLayout.tsx
type: bug
ordinal: 646000
workflow_history:
  - at: '2026-12-16T01:23:34Z'
    status: To Do
  - at: '2026-12-16T08:07:24Z'
    from: To Do
    status: In Progress
  - at: '2026-12-16T08:08:45Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3, 4], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
On a parent project's records page in the browser, such as /projects/commerce/decisions/1, two links assume the workspace root owns the task. The "Referenced by" link for COM-1 opens /projects/@root/tasks/COM-1 and shows "Task COM-1 was not found". A decision promoted from a question in COM-1 shows its source question as .::COM-1#q1 and links to the root. Both links build their own address with a fixed /tasks layout, while task IDs in the record's text use taskPageHref (src/web/lib/task-links.ts) since BACK-1042. RecordPage.tsx also holds another agent's open web work; start after that work has landed.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 On a parent project's records page, the "Referenced by" link of a task in that project opens that task.
- [x] #2 A decision promoted from a question in a parent project's task names that project in its source question and opens that question.
- [x] #3 Both links follow the same address rule as task IDs in the record's text, including the remembered tasks layout.
- [x] #4 Root records pages and single-project pages keep their current links.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Read the current parent project from browser access. Use taskPageHref for parent record backlinks and promoted questions, preserving explicit cross-project, root and standalone links.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Reproduced the broken parent link. Under commerce the backlink now opens COM-1 with the saved Flow layout and the source question names commerce and links to #q2. Explicit outside projects, standalone records and root links keep their routes. Types, Biome, hygiene and 105 focused tests passed.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Reproduced the broken parent link. Under commerce the backlink now opens COM-1 with the saved Flow layout and the source question names commerce and links to #q2. Explicit outside projects, standalone records and root links keep their routes. Types, Biome, hygiene and 105 focused tests passed.
<!-- SECTION:FINAL_SUMMARY:END -->
