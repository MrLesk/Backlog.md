---
id: BACK-1012
title: Say how many more items a shortened statistics list has
status: To Do
assignee: []
created_date: '2026-12-15T21:52:28Z'
labels: []
dependencies: []
references:
  - src/formatters/statistics-plain-text.ts
type: enhancement
ordinal: 591000
workflow_history:
  - at: '2026-12-15T21:52:29Z'
    status: To Do
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
`backlog statistics --plain` prints a count and then a list that stops at a fixed length: "Proposed Decisions: 5" is followed by three decisions, "Drafts to Triage (6)" by five drafts. Nothing says that the list was cut, so a person or an agent reading the report takes the list as complete. The flags that show the rest exist already.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 With five proposed decisions the plain report lists three and then states that two more exist.
- [ ] #2 Every list in the plain report that ends before its total states how many items are left.
- [ ] #3 A list that is shown completely, by default or with --max-count, has no such line.
- [ ] #4 With --skip the stated remainder counts only the items after the printed ones.
- [ ] #5 The JSON report is unchanged.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 bun run check:types passes when TypeScript touched
- [ ] #2 bun run check . passes when formatting/linting touched
- [ ] #3 bun test (or scoped test) passes
<!-- DOD:END -->
