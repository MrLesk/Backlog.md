---
id: BACK-1011
title: Rank unblockers that can be started ahead of blocked ones
status: To Do
assignee: []
created_date: '2026-12-15T21:52:27Z'
labels: []
dependencies: []
references:
  - src/core/statistics.ts
  - src/formatters/statistics-plain-text.ts
  - src/ui/statistics-tui.ts
type: bug
ordinal: 590000
workflow_history:
  - at: '2026-12-15T21:52:28Z'
    status: To Do
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The "Next" queue in Statistics lists the tasks whose completion frees the most work. A task that is itself blocked can lead that list, because the ranking looks at how many tasks it would free before it looks at whether it can be started. The plain report and the browser then label it with its status, for example "To Do", and the terminal labels an unblocker that is in progress as "blocked". A person or agent picking the top entry is sent to work that cannot start.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 In a chain where a ready task blocks a second task that alone blocks two more, the ready task is listed first in the CLI, the terminal and the browser.
- [ ] #2 Among unblockers that can be worked on, the order stays as before: tasks made ready immediately, then downstream reach.
- [ ] #3 An unblocker that waits on another task is shown as blocked in all three interfaces, not with its status name.
- [ ] #4 An unblocker that is in progress or waits on an answer is never shown as blocked.
- [ ] #5 Project and workspace reports order the same unblockers the same way.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 bun run check:types passes when TypeScript touched
- [ ] #2 bun run check . passes when formatting/linting touched
- [ ] #3 bun test (or scoped test) passes
<!-- DOD:END -->
