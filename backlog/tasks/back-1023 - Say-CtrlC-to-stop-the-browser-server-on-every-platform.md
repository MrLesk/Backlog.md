---
id: BACK-1023
title: Say Ctrl+C to stop the browser server on every platform
status: To Do
assignee: []
created_date: '2026-12-15T21:52:39Z'
labels: []
dependencies: []
references:
  - src/server/index.ts
  - src/cli.ts
type: bug
ordinal: 602000
workflow_history:
  - at: '2026-12-15T21:52:40Z'
    status: To Do
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
On macOS, `backlog browser` prints "Press Cmd+C to stop the server", and `backlog browser --help` says "Ctrl+C or Cmd+C to stop" on every platform. In a macOS terminal Cmd+C copies the selection and Ctrl+C stops the process, as everywhere else. Someone who follows the message cannot stop the server and has to work out why.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The start message of `backlog browser` names Ctrl+C on macOS, Linux and Windows.
- [ ] #2 `backlog browser --help` names only Ctrl+C.
- [ ] #3 No other text shipped in the binary tells people to press Cmd+C to stop a process.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 bun run check:types passes when TypeScript touched
- [ ] #2 bun run check . passes when formatting/linting touched
- [ ] #3 bun test (or scoped test) passes
<!-- DOD:END -->
