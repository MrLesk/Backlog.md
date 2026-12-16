---
id: BACK-1026
title: Label the workspace's own records with the selector . in workspace lists
status: To Do
assignee: []
created_date: '2026-12-15T22:23:05Z'
updated_date: '2026-12-16T01:19:12Z'
field_updated_at:
  content: '2026-12-16T01:19:12.388Z'
labels: []
dependencies: []
references:
  - src/core/superproject-queries.ts
  - src/core/workspace.ts
type: bug
ordinal: 605000
workflow_history:
  - at: '2026-12-15T22:23:06Z'
    status: To Do
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
At a workspace root, plain lists tag the workspace's own records [root]. A person or agent who passes that to --project root is told the project is unknown, and the message does not mention '.', the selector that works. JSON and task flow already say '.', and every other printed tag is a working selector.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Plain task list, draft list, doc list, decision list and search at a workspace root tag the workspace's own records [.].
- [ ] #2 The terminal workspace task and search lists show the same tag.
- [ ] #3 Passing the tag's value to --project selects those records.
- [ ] #4 An unknown --project value is answered with a message that names --project . for the workspace root and points to backlog workspace list.
- [ ] #5 Child project tags and all JSON output are unchanged.
- [ ] #6 The "workspace plain rows" test in src/test/workspace-list.test.ts also covers the workspace's own records, selected with '.'.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 bun run check:types passes when TypeScript touched
- [ ] #2 bun run check . passes when formatting/linting touched
- [ ] #3 bun test (or scoped test) passes
<!-- DOD:END -->
