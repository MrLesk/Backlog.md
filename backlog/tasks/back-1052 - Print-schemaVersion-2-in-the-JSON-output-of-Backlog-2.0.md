---
id: BACK-1052
title: Print schemaVersion 2 in the JSON output of Backlog 2.0
status: To Do
assignee: []
created_date: '2026-12-15T22:23:49Z'
labels: []
dependencies:
  - BACK-1004
  - BACK-1005
references:
  - CLI-INSTRUCTIONS.md
  - src/formatters/json-output.ts
type: bug
ordinal: 631000
workflow_history:
  - at: '2026-12-15T22:23:51Z'
    status: To Do
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The JSON contract shipped with v1.57.4 says that removing, renaming or retyping a documented field, or changing what it means, requires a new schemaVersion. Backlog 2.0 already removed `project` from task entries (BACK-889), replaced document `type` and `tags` with `labels` (BACK-904) and gives `project` a new meaning in workspace entries, while every command still prints schemaVersion 1. A script written against 1.x cannot tell which shape it receives. The maintainer decided on 2026-12-15 that 2.0 prints schemaVersion 2.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Every JSON output that carries a schemaVersion prints 2, in a project and at a workspace root, including `--watch` output.
- [ ] #2 CLI-INSTRUCTIONS.md and the shipped guides show schemaVersion 2 and list the fields that changed since version 1.
- [ ] #3 The documented rule that removing, renaming, retyping or changing a field needs a new schemaVersion stays, stated for version 2.
- [ ] #4 No JSON output prints schemaVersion 1 any more.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 bun run check:types passes when TypeScript touched
- [ ] #2 bun run check . passes when formatting/linting touched
- [ ] #3 bun test (or scoped test) passes
<!-- DOD:END -->
