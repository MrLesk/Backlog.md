---
id: BACK-1029
title: Tag projects in statistics the same way workspace lists do
status: To Do
assignee: []
created_date: '2026-12-15T22:23:10Z'
labels: []
dependencies:
  - BACK-1026
references:
  - src/formatters/statistics-plain-text.ts
  - src/core/statistics.ts
type: bug
ordinal: 608000
workflow_history:
  - at: '2026-12-15T22:23:12Z'
    status: To Do
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
backlog statistics --plain at a workspace root tags a nested project's tasks [commerce/checkout-api] and its decisions [checkout-api], and leaves the root's records untagged. So two lines read 'decision-1', one with a tag and one without. Under --project commerce, commerce's own records are untagged and the children are tagged relative to commerce. A reader cannot tell the records apart or copy a tag into --project.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 In a workspace statistics report, every task, decision, draft and file-collision line tags its project the way task list does.
- [ ] #2 The workspace's own records are tagged [.], and a nested project's tasks, decisions and drafts all carry its full path, such as [commerce/checkout-api].
- [ ] #3 With --project <parent>, the parent's own records carry the parent's key, the other tags match the unscoped report, and the JSON names the parent by its key instead of '.'.
- [ ] #4 A single-project report, including one run with --project ., has no project tags.
- [ ] #5 File keys in overlap lines keep their project:path form.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 bun run check:types passes when TypeScript touched
- [ ] #2 bun run check . passes when formatting/linting touched
- [ ] #3 bun test (or scoped test) passes
<!-- DOD:END -->
