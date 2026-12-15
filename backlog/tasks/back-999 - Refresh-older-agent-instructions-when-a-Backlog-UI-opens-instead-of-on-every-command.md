---
id: BACK-999
title: >-
  Refresh older agent instructions when a Backlog UI opens instead of on every
  command
status: To Do
assignee: []
created_date: '2026-12-15T21:52:13Z'
labels: []
dependencies: []
references:
  - src/agent-instructions.ts
  - src/cli.ts
type: enhancement
ordinal: 578000
workflow_history:
  - at: '2026-12-15T21:52:14Z'
    status: To Do
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
After a CLI upgrade, every Backlog command rewrites an older Backlog section in AGENTS.md and CLAUDE.md and says nothing. An agent that runs a read command finds tracked files changed in the middle of its task, and gains nothing because it read the file earlier. On a read-only checkout every command prints a stack trace. A person is present when the terminal UI or the web UI opens, so the refresh belongs there. `backlog init` keeps installing and updating the section as it does today.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Commands that print text, such as `backlog task list --plain`, `backlog agent-instructions` and `backlog --plain`, leave an older Backlog section in AGENTS.md and CLAUDE.md unchanged and print nothing about it.
- [ ] #2 Opening the terminal UI with `backlog`, `backlog board` or `backlog overview`, or starting `backlog browser`, refreshes older and unversioned sections in the project or workspace root it starts in, by the same rules as before.
- [ ] #3 When a file cannot be updated, one line names the file and the reason, no stack trace is printed, and the UI opens.
- [ ] #4 When a file was updated, one line on the launching terminal names it.
- [ ] #5 `backlog init` creates and updates the section exactly as before.
- [ ] #6 README and `backlog instructions overview` describe the new moment and still explain that removing the section opts out until the next `backlog init`.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 bun run check:types passes when TypeScript touched
- [ ] #2 bun run check . passes when formatting/linting touched
- [ ] #3 bun test (or scoped test) passes
<!-- DOD:END -->
